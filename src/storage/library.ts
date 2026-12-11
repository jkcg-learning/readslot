import {
  emptyLibrary,
  encodeBackup,
  librarySchema,
  type Library,
} from "../domain/library";

const database = "readslot-local";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("library");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new Error(
          "Local storage could not open. Check available disk space and try again.",
        ),
      );
  });
}

/** Read the local snapshot; malformed data fails visibly rather than resetting it. */
export async function loadLibrary(): Promise<Library> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("library", "readonly");
    const request = tx.objectStore("library").get("current");
    request.onsuccess = () => {
      try {
        resolve(librarySchema.parse(request.result ?? emptyLibrary()));
      } catch {
        reject(
          new Error(
            "Stored data needs recovery. Do not remove the extension; use your last backup.",
          ),
        );
      }
    };
    request.onerror = () =>
      reject(new Error("Could not read the local library."));
    tx.oncomplete = () => db.close();
    tx.onabort = () => {
      db.close();
      reject(new Error("Local read was interrupted."));
    };
  });
}

/** Atomically read, mutate, validate, and commit; concurrent extension pages cannot lose edits. */
export async function changeLibrary(
  update: (library: Library) => void,
): Promise<Library> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("library", "readwrite");
    let updated: Library;
    let failure: unknown;
    const store = tx.objectStore("library");
    const request = store.get("current");
    request.onsuccess = () => {
      try {
        updated = librarySchema.parse(request.result ?? emptyLibrary());
        update(updated);
        updated = librarySchema.parse(updated);
        // shortcut: one bounded snapshot; split per-item stores if measured write latency grows.
        encodeBackup(updated);
        store.put(updated, "current");
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve(updated);
    };
    tx.onabort = () => {
      db.close();
      reject(
        failure ??
          new Error("Could not save locally. Free some disk space and retry."),
      );
    };
    tx.onerror = () => {
      failure ??= new Error(
        "Could not save locally. Your previous library is intact.",
      );
    };
  });
}
