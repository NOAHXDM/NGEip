export interface EmulatorAddress {
  host: string;
  port: number;
}

export function parseEmulatorAddress(args: readonly unknown[]): EmulatorAddress {
  const address = args.find((arg): arg is string => /^[\w.-]+:\d+$/.test(String(arg)));
  if (!address) throw new Error('Firestore emulator address is missing from the Karma client args.');
  const [host, port] = address.split(':');
  return { host, port: Number(port) };
}

export function firestoreEmulatorAddress(): EmulatorAddress {
  return parseEmulatorAddress(globalThis.window?.__karma__?.config?.args ?? []);
}
