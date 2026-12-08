export {
  IFirestore,
  IFirestoreService,
  type IFirestoreReadOptions,
  type IFirestoreCollectionOptions,
  type ILiveDoc,
  type ILiveCollection,
} from './firestore/interfaces';
export { FirestoreService, mapDocSnapshot, resolveFirestoreForApp } from './firestore/firestore-service';
export {
  firestoreDoc,
  firestoreCollection,
  type IFirestoreDocDecoratorOptions,
  type IFirestoreCollectionDecoratorOptions,
} from './firestore/firestore-decorators';
export {
  FirestoreAttributePattern,
  FirestoreBindingCommand,
  FirestoreBindingInstruction,
  FirestoreBindingInstructionRenderer,
  FirestoreBinding,
} from './firestore/firestore-binding';
export { TimestampValueConverter, type TimestampFormat } from './firestore/timestamp-value-converter';
