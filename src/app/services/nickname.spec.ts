import { FormControl } from '@angular/forms';

import { findNicknameHolder, isValidNicknameInput, nicknameFormatValidator, nicknameKey } from './nickname';

// 與 functions/test/duty-roster.test.cjs 同一組測試向量。
const VECTORS: [string, string][] = [
  ['星星', '星星'], ['Kevin', 'kevin'], ['nova', 'nova'], ['33', '33'], ['３３', '33'], ['Ａ', 'a'],
  ['𠀋字', '𠀋字'], ['かな', 'かな'], ['café', 'café'], ['  Nova  ', 'nova'], ['a'.repeat(20), 'a'.repeat(20)],
];
const REJECTS = ['a'.repeat(21), 'é', 'Kevin/33', 'a b', 'a　b', '😀', 'a-b', 'İ', 'a\nb'];

describe('暱稱格式與比對鍵', () => {
  it('中文、擴充區漢字、全形數字、假名、預組 é、20 個字可用；全形半形與大小寫同鍵', () => {
    for (const [input, key] of VECTORS) expect(nicknameKey(input)).withContext(input).toBe(key);
  });

  it('21 個字、組合字元、斜線、空白、全形空白、換行、emoji、符號拒絕', () => {
    for (const input of REJECTS) {
      expect(nicknameKey(input)).withContext(JSON.stringify(input)).toBeNull();
      expect(isValidNicknameInput(input)).toBeFalse();
    }
  });

  it('空輸入代表清空，視為合法', () => {
    expect(isValidNicknameInput('')).toBeTrue();
    expect(isValidNicknameInput('   ')).toBeTrue();
    expect(isValidNicknameInput(null)).toBeTrue();
  });

  it('表單驗證器', () => {
    const validator = nicknameFormatValidator();
    expect(validator(new FormControl('Kevin/33'))).toEqual({ nicknameFormat: true });
    expect(validator(new FormControl('Kevin'))).toBeNull();
    expect(validator(new FormControl(''))).toBeNull();
  });
});

describe('暱稱重複檢查', () => {
  const users = [
    { uid: 'a', name: '甲', nickname: 'Nova' },
    { uid: 'b', name: '乙', nickname: 'Gone', exitDate: { seconds: 1 } },
    { uid: 'c', name: '丙' },
  ];

  it('不分大小寫與全形半形比對在職同仁，回傳持有人', () => {
    expect(findNicknameHolder(users, 'nova', 'c')?.name).toBe('甲');
    expect(findNicknameHolder(users, 'ＮＯＶＡ', 'c')?.name).toBe('甲');
  });

  it('排除編輯對象本人（含管理員代填）與離職同仁', () => {
    expect(findNicknameHolder(users, 'Nova', 'a')).toBeNull();
    expect(findNicknameHolder(users, 'gone', 'c')).toBeNull();
    expect(findNicknameHolder(users, '', 'c')).toBeNull();
  });
});
