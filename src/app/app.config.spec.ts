import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY } from 'rxjs';
import { appConfig } from './app.config';
import { SystemConfigService } from './services/system-config.service';

describe('appConfig', () => {
  it('啟動時不建立授權，不等待 Firestore transaction', async () => {
    const createLicenseIfNotExists = jasmine
      .createSpy('createLicenseIfNotExists')
      .and.returnValue(EMPTY);
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        { provide: SystemConfigService, useValue: { createLicenseIfNotExists } },
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    expect(createLicenseIfNotExists).not.toHaveBeenCalled();
  });
});
