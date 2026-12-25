import { fromRef, Query, QuerySnapshot } from '@angular/fire/firestore';
import { map, Observable, skipWhile } from 'rxjs';

export function serverSnapshots(query: Query): Observable<QuerySnapshot> {
  return (fromRef(query, { includeMetadataChanges: true }) as Observable<QuerySnapshot>).pipe(
    skipWhile((snapshot) => snapshot.metadata.fromCache)
  );
}

export function serverCollectionData<T>(query: Query): Observable<(T & { id: string })[]> {
  return serverSnapshots(query).pipe(
    map(({ docs }) => docs.map((document) => ({ ...(document.data() as T), id: document.id })))
  );
}
