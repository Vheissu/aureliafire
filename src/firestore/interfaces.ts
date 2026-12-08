import { DI } from '@aurelia/kernel';
import type {
  CollectionReference,
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  Firestore,
  FirestoreDataConverter,
  Query,
  QueryConstraint,
  QuerySnapshot,
  SetOptions,
  UpdateData,
  WithFieldValue,
} from 'firebase/firestore';

export const IFirestore = /*@__PURE__*/DI.createInterface<Firestore>('IFirestore');

export interface IFirestoreReadOptions<T = DocumentData> {
  /** Field injected with the document id. `false` disables. Defaults to the app config's `idField` (`'id'`). */
  idField?: string | false;
  /** Field injected with the `DocumentReference`. `false`/omitted disables. */
  refField?: string | false;
  converter?: FirestoreDataConverter<T>;
  /** Named Firebase app to read from. */
  app?: string;
  /** Returned (doc reads) or used for missing docs when no snapshot exists. */
  defaultValue?: T;
  onError?: (error: Error) => void;
}

export interface IFirestoreCollectionOptions<T = DocumentData> extends Omit<IFirestoreReadOptions<T[]>, 'converter'> {
  /** Per-document converter applied to each result. */
  converter?: FirestoreDataConverter<T>;
  constraints?: QueryConstraint[];
  /** Build a `Query` from the collection ref; takes precedence over `constraints`. */
  query?: (ref: CollectionReference<DocumentData>) => Query<DocumentData>;
}

export interface ILiveDoc<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  exists: boolean;
  snapshot: DocumentSnapshot<T> | null;
  unsubscribe(): void;
  dispose(): void;
}

export interface ILiveCollection<T> {
  data: T[];
  loading: boolean;
  error: Error | null;
  empty: boolean;
  size: number;
  snapshot: QuerySnapshot<T> | null;
  unsubscribe(): void;
  dispose(): void;
}

export const IFirestoreService = /*@__PURE__*/DI.createInterface<IFirestoreService>('IFirestoreService');
export interface IFirestoreService {
  getFirestore(appName?: string): Firestore;
  docRef<T = DocumentData>(pathOrRef: string | DocumentReference<T>, options?: { app?: string; converter?: FirestoreDataConverter<T> }): DocumentReference<T>;
  collectionRef<T = DocumentData>(pathOrRef: string | CollectionReference<T>, options?: { app?: string; converter?: FirestoreDataConverter<T> }): CollectionReference<T>;
  getDoc<T = DocumentData>(pathOrRef: string | DocumentReference<T>, options?: IFirestoreReadOptions<T>): Promise<T | null>;
  getCollection<T = DocumentData>(pathOrRef: string | CollectionReference<T> | Query<T>, options?: IFirestoreCollectionOptions<T>): Promise<T[]>;
  liveDoc<T = DocumentData>(pathOrRef: string | DocumentReference<T>, options?: IFirestoreReadOptions<T>): ILiveDoc<T>;
  liveCollection<T = DocumentData>(pathOrRef: string | CollectionReference<T> | Query<T>, options?: IFirestoreCollectionOptions<T>): ILiveCollection<T>;
  addDoc<T extends DocumentData = DocumentData>(pathOrRef: string | CollectionReference<T>, data: WithFieldValue<T>, appName?: string): Promise<DocumentReference<T>>;
  setDoc<T extends DocumentData = DocumentData>(pathOrRef: string | DocumentReference<T>, data: WithFieldValue<T>, options?: SetOptions & { app?: string }): Promise<void>;
  updateDoc<T extends DocumentData = DocumentData>(pathOrRef: string | DocumentReference<T>, data: UpdateData<T>, appName?: string): Promise<void>;
  deleteDoc(pathOrRef: string | DocumentReference, appName?: string): Promise<void>;
}
