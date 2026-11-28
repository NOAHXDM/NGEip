import { Pipe, PipeTransform } from '@angular/core';
import { SubsidyStatus } from '../services/subsidy.service';

@Pipe({
  name: 'subsidyStatus',
  standalone: true,
})
export class SubsidyStatusPipe implements PipeTransform {
  private statusMap: Record<SubsidyStatus, string> = {
    pending: '待審核',
    approved: '已核准',
    rejected: '已拒絕',
  };

  transform(value: SubsidyStatus): string {
    return this.statusMap[value] || '-';
  }
}
