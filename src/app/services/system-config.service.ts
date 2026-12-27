import { Injectable, inject, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import {
  FieldValue,
  Firestore,
  Timestamp,
  doc,
  docData,
  setDoc,
} from '@angular/fire/firestore';
import { from, Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class SystemConfigService {
  firestore: Firestore = inject(Firestore);
  private injector = inject(EnvironmentInjector);
  license$ = runInInjectionContext(this.injector, () =>
    docData(
      doc(this.firestore, 'systemConfig', 'license')
    ) as Observable<License>
  );
  constructor() {}

  updateLicense(
    maxUsers: number,
    initialSettlementYear: number,
    timeFilterRange: boolean,
    overtimePriorityReplacedByLeave: number[]
  ) {
    const systemConfigRef = doc(this.firestore, 'systemConfig', 'license');
    return from(
      setDoc(
        systemConfigRef,
        {
          maxUsers,
          initialSettlementYear,
          timeFilterRange,
          overtimePriorityReplacedByLeave,
        },
        { merge: true }
      )
    );
  }
}

export interface License {
  maxUsers: number;
  lastUpdated: Timestamp | FieldValue;
  initialSettlementYear: number;
  timeFilterRange: boolean;
  overtimePriorityReplacedByLeave: number[];
}
