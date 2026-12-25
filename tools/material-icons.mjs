import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { TmplAstRecursiveVisitor, parseTemplate, tmplAstVisitAll } from '@angular/compiler';
import ts from 'typescript';

const ICON_REFERENCE = /icons?$/i;
const LIGATURE_LOOKUP = 4;
const EXTENSION_LOOKUP = 7;
const WOFF2_HEADER_BYTES = 48;
const WOFF2_CUSTOM_TAG = 63;
const WOFF2_TAGS = { 0: 'cmap', 10: 'glyf', 11: 'loca', 28: 'GSUB' };

export const UPDATE_INSTRUCTIONS =
  '請執行 `uv run tools/material-icons-subset.py`（需要網路）重新產生字型，並提交 public/fonts 與 src/index.html 的變更。';

function woff2Tables(file) {
  let position = WOFF2_HEADER_BYTES;
  const readBase128 = () => {
    let value = 0;
    let byte;
    do {
      byte = file[position++];
      value = value * 128 + (byte & 127);
    } while (byte & 128);
    return value;
  };
  let offset = 0;
  const entries = Array.from({ length: file.readUInt16BE(12) }, () => {
    const flags = file[position++];
    const tagIndex = flags & 63;
    if (tagIndex === WOFF2_CUSTOM_TAG) position += 4;
    const tag = WOFF2_TAGS[tagIndex] ?? tagIndex;
    const isGlyphData = tag === 'glyf' || tag === 'loca';
    const isTransformed = isGlyphData ? flags >> 6 !== 3 : flags >> 6 !== 0;
    const originalLength = readBase128();
    const length = isTransformed ? readBase128() : originalLength;
    const start = offset;
    offset += length;
    return [tag, start, length];
  });
  const data = brotliDecompressSync(file.subarray(position, position + file.readUInt32BE(20)));
  return Object.fromEntries(entries.map(([tag, start, length]) => [tag, data.subarray(start, start + length)]));
}

const readUInt16List = (table, start, count) =>
  Array.from({ length: count }, (_, index) => table.readUInt16BE(start + index * 2));

function characterByGlyph(cmap) {
  const characters = new Map();
  for (let record = 0; record < cmap.readUInt16BE(2); record++) {
    const table = cmap.subarray(cmap.readUInt32BE(4 + record * 8 + 4));
    if (table.readUInt16BE(0) !== 4) continue;
    const segments = table.readUInt16BE(6) / 2;
    const [ends, starts, deltas, rangeOffsets] = [14, 16 + segments * 2, 16 + segments * 4, 16 + segments * 6]
      .map((start) => readUInt16List(table, start, segments));
    for (let segment = 0; segment < segments; segment++) {
      for (let code = starts[segment]; code <= ends[segment] && code < 128; code++) {
        const rangeOffset = rangeOffsets[segment];
        const glyph = rangeOffset
          ? table.readUInt16BE(16 + segments * 6 + segment * 2 + rangeOffset + (code - starts[segment]) * 2)
          : code;
        if (glyph) characters.set((glyph + deltas[segment]) & 0xffff, String.fromCharCode(code));
      }
    }
  }
  return characters;
}

function coverageGlyphs(table) {
  const count = table.readUInt16BE(2);
  if (table.readUInt16BE(0) === 1) return readUInt16List(table, 4, count);
  return Array.from({ length: count }, (_, index) => readUInt16List(table, 4 + index * 6, 2))
    .flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, index) => first + index));
}

export function iconNamesInFont(file) {
  const { cmap, GSUB } = woff2Tables(file);
  const characters = characterByGlyph(cmap);
  const names = new Set();
  const offsetsAt = (table, start) => readUInt16List(table, start + 2, table.readUInt16BE(start));
  const lookupList = GSUB.subarray(GSUB.readUInt16BE(8));
  for (const lookupOffset of offsetsAt(lookupList, 0)) {
    const lookup = lookupList.subarray(lookupOffset);
    for (const subtableOffset of offsetsAt(lookup, 4)) {
      let type = lookup.readUInt16BE(0);
      let subtable = lookup.subarray(subtableOffset);
      if (type === EXTENSION_LOOKUP) {
        type = subtable.readUInt16BE(2);
        subtable = subtable.subarray(subtable.readUInt32BE(4));
      }
      if (type !== LIGATURE_LOOKUP) continue;
      const firstGlyphs = coverageGlyphs(subtable.subarray(subtable.readUInt16BE(2)));
      offsetsAt(subtable, 4).forEach((setOffset, index) => {
        const ligatureSet = subtable.subarray(setOffset);
        for (const ligatureOffset of offsetsAt(ligatureSet, 0)) {
          const ligature = ligatureSet.subarray(ligatureOffset);
          const rest = readUInt16List(ligature, 4, ligature.readUInt16BE(2) - 1);
          names.add([firstGlyphs[index], ...rest].map((glyph) => characters.get(glyph)).join(''));
        }
      });
    }
  }
  return names;
}

const ASSIGNMENTS = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

const unwrap = (node) => {
  while (
    ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)
  ) node = node.expression;
  return node;
};

function referencedName(node) {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isCallExpression(node)) return referencedName(node.expression);
  if (ts.isElementAccessExpression(node)) return referencedName(node.expression);
  return '';
}

class IconUsage {
  names = new Map();
  unresolved = [];

  add(name, location) {
    this.names.set(name, this.names.get(name) ?? location);
  }

  addExpression(expression, location) {
    const node = unwrap(expression);
    const addAll = (nodes) => nodes.forEach((child) => this.addExpression(child, location));
    if (ts.isStringLiteralLike(node)) return void (node.text.trim() && this.add(node.text.trim(), location));
    if (node.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(node) && node.text === 'undefined')) return;
    if (ts.isConditionalExpression(node)) return addAll([node.whenTrue, node.whenFalse]);
    if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.kind;
      if (operator === ts.SyntaxKind.AmpersandAmpersandToken) return addAll([node.right]);
      if (operator === ts.SyntaxKind.BarBarToken || operator === ts.SyntaxKind.QuestionQuestionToken) {
        return addAll([node.left, node.right]);
      }
    }
    if (ts.isArrayLiteralExpression(node)) return addAll([...node.elements]);
    if (ts.isObjectLiteralExpression(node) && node.properties.every(ts.isPropertyAssignment)) {
      return addAll(node.properties.map((property) => property.initializer));
    }
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return this.addFunctionResult(node, location);
    if (!ICON_REFERENCE.test(referencedName(node))) this.unresolved.push(`${location}：${node.getText()}`);
  }

  addFunctionResult({ body }, location) {
    if (!body) return;
    if (!ts.isBlock(body)) return this.addExpression(body, location);
    const visit = (node) => {
      if (ts.isReturnStatement(node) && node.expression) this.addExpression(node.expression, location);
      if (!ts.isFunctionLike(node)) ts.forEachChild(node, visit);
    };
    visit(body);
  }

  addTemplateExpression(source, location) {
    const file = ts.createSourceFile('template.ts', `(${source})`, ts.ScriptTarget.Latest, true);
    const [statement] = file.statements;
    if (file.parseDiagnostics.length || !statement) return void this.unresolved.push(`${location}：${source.trim()}`);
    this.addExpression(statement.expression, location);
  }

  addTemplateValue({ ast, source }, location) {
    if (!ast.strings) return this.addTemplateExpression(source, location);
    if (ast.expressions.length > 1 || ast.strings.some((text) => text.trim())) {
      return void this.unresolved.push(`${location}：${source.trim()}`);
    }
    this.addTemplateExpression(source.trim().slice(2, -2), location);
  }
}

class IconTemplateVisitor extends TmplAstRecursiveVisitor {
  iconDepth = 0;

  constructor(usage, location) {
    super();
    this.usage = usage;
    this.location = location;
  }

  visitElement(element) {
    this.visitIconAttributes(element);
    const isIcon = element.name === 'mat-icon' ||
      element.attributes.some(({ name, value }) => name === 'class' && value.split(/\s+/).includes('material-icons'));
    this.iconDepth += isIcon ? 1 : 0;
    super.visitElement(element);
    this.iconDepth -= isIcon ? 1 : 0;
  }

  visitTemplate(template) {
    this.visitIconAttributes(template);
    super.visitTemplate(template);
  }

  visitComponent(component) {
    this.visitIconAttributes(component);
    super.visitComponent(component);
  }

  visitIconAttributes({ attributes, inputs }) {
    for (const { name, value } of attributes) {
      if (ICON_REFERENCE.test(name) && value.trim()) this.usage.add(value.trim(), this.location);
    }
    for (const { name, value } of inputs) {
      if (ICON_REFERENCE.test(name)) this.usage.addTemplateValue(value, this.location);
    }
  }

  visitLetDeclaration({ name, value }) {
    if (ICON_REFERENCE.test(name)) this.usage.addTemplateValue(value, this.location);
  }

  visitForLoopBlock(block) {
    if (ICON_REFERENCE.test(block.item.name)) this.usage.addTemplateValue(block.expression, this.location);
    tmplAstVisitAll(this, block.children);
    block.empty?.visit(this);
  }

  visitVariable({ name }) {
    if (ICON_REFERENCE.test(name)) this.usage.unresolved.push(`${this.location}：樣板變數 ${name}`);
  }

  visitText({ value }) {
    if (this.iconDepth && value.trim()) this.usage.add(value.trim(), this.location);
  }

  visitBoundText({ value }) {
    if (this.iconDepth) this.usage.addTemplateValue(value, this.location);
  }
}

function collectFromTemplate(usage, template, file) {
  const { nodes, errors } = parseTemplate(template, file);
  if (errors?.length) return usage.unresolved.push(`${file}：樣板無法解析，${errors[0].msg}`);
  tmplAstVisitAll(new IconTemplateVisitor(usage, file), nodes);
}

function collectCallArguments(usage, sourceFiles, callable, index) {
  const name = callable.name?.text ?? callable.parent.name?.text;
  let calls = 0;
  const visit = (node) => {
    if (ts.isCallExpression(node) && name && referencedName(node.expression) === name) {
      calls++;
      if (node.arguments[index]) usage.addExpression(node.arguments[index], locationOf(node));
    }
    ts.forEachChild(node, visit);
  };
  sourceFiles.forEach(visit);
  return calls;
}

function locationOf(node) {
  const file = node.getSourceFile();
  return `${file.fileName}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
}

function collectFromTypeScript(usage, sourceFiles) {
  const visit = (node) => {
    const name = node.name?.text ?? '';
    const location = locationOf(node);
    if (ts.isPropertyAssignment(node) && name === 'template') {
      const template = unwrap(node.initializer);
      if (ts.isStringLiteralLike(template)) collectFromTemplate(usage, template.text, node.getSourceFile().fileName);
      else usage.unresolved.push(`${location}：template 不是純字串`);
    } else if (ts.isBinaryExpression(node) && ASSIGNMENTS.has(node.operatorToken.kind) &&
      ICON_REFERENCE.test(referencedName(node.left))) {
      usage.addExpression(node.right, location);
    } else if (ICON_REFERENCE.test(name)) {
      if (ts.isParameter(node)) {
        if (node.initializer) usage.addExpression(node.initializer, location);
        const callable = node.parent;
        if (callable.body && !collectCallArguments(usage, sourceFiles, callable, callable.parameters.indexOf(node))) {
          usage.unresolved.push(`${location}：找不到參數 ${name} 的呼叫端`);
        }
      } else if (ts.isBindingElement(node) && node.propertyName && !ICON_REFERENCE.test(node.propertyName.text)) {
        usage.unresolved.push(`${location}：${node.getText()}`);
      } else if (ts.isVariableDeclaration(node) && ts.isForOfStatement(node.parent.parent)) {
        usage.addExpression(node.parent.parent.expression, location);
      } else if (ts.isPropertyDeclaration(node) && ts.canHaveDecorators(node) && ts.getDecorators(node)?.length) {
        usage.unresolved.push(`${location}：無法追蹤 @Input ${name}`);
      } else if (ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node) || ts.isVariableDeclaration(node)) {
        if (node.initializer) usage.addExpression(node.initializer, location);
      } else if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isGetAccessor(node)) {
        usage.addFunctionResult(node, location);
      }
    }
    ts.forEachChild(node, visit);
  };
  sourceFiles.forEach(visit);
}

export function iconsUsedIn(sources) {
  const usage = new IconUsage();
  const files = Object.entries(sources);
  for (const [file, text] of files) if (file.endsWith('.html')) collectFromTemplate(usage, text, file);
  collectFromTypeScript(usage, files
    .filter(([file]) => file.endsWith('.ts'))
    .map(([file, text]) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)));
  return usage;
}

export function iconProblems(sources, fontNames) {
  const { names, unresolved } = iconsUsedIn(sources);
  const missing = [...names].filter(([name]) => !fontNames.has(name));
  return [
    ...missing.map(([name, location]) => `${location}：圖示「${name}」不在子集字型內，畫面會顯示英文字。${UPDATE_INSTRUCTIONS}`),
    ...unresolved.map((detail) => `${detail}：無法判定圖示名稱。請改用字串常值，或讓提供名稱的變數、屬性與函式以 icon 結尾。`),
  ];
}

export function readSources(rootDir) {
  const sourceDir = path.join(rootDir, 'src/app');
  return Object.fromEntries(readdirSync(sourceDir, { recursive: true })
    .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith('.spec.ts'))
    .map((file) => [path.join('src/app', file), readFileSync(path.join(sourceDir, file), 'utf8')]));
}

export const contentHash = (file) => createHash('sha256').update(file).digest('hex').slice(0, 8);
