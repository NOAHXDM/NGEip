import { parseEmulatorAddress } from './firestore-emulator-address';

describe('parseEmulatorAddress', () => {
  it('從 Karma 參數取出 Emulator 位址', () => {
    expect(parseEmulatorAddress(['evaluationIntegration', '127.0.0.1:49874'])).toEqual({
      host: '127.0.0.1',
      port: 49874,
    });
  });

  it('缺少位址時拋出錯誤，不退回固定 port', () => {
    expect(() => parseEmulatorAddress(['evaluationIntegration', null])).toThrowError(/address is missing/);
  });
});
