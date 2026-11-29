import { createInitialState } from "../utils/seedData.js";
import { formatDateKey, getLogicalDateKey } from "../utils/dateUtils.js";
import { normalizeBackup } from "./schema.js";
import { normalizeTimer } from "./focus.js";

export const STORAGE_KEY = "lifeos_state_v1";
const LEGACY_TIMER = "lifeos_timer_v1";
const DATABASE = "lifeos-coordination";
const TABLE = "writers";
let database;
function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          database = undefined;
        };
        db.onclose = () => {
          database = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

// Each writer reads the previous committed snapshot in the same IndexedDB transaction.
// Storage events wake other tabs. The localStorage mirror remains available to legacy
// exports and is only updated after the IndexedDB write request succeeds.
export async function exclusive(job) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TABLE, "readwrite");
    const table = tx.objectStore(TABLE);
    const load = table.get(STORAGE_KEY);
    let value,
      failure,
      previous,
      staged,
      mirrored = false;
    function abort(error) {
      failure = error;
      tx.abort();
    }
    load.onsuccess = () => {
      try {
        const canonical = load.result;
        const source = window.localStorage;
        const view = {
          getItem: (key) =>
            key === STORAGE_KEY && canonical !== undefined
              ? canonical
              : source.getItem(key),
          setItem: (_, encoded) => {
            staged = encoded;
          },
        };
        value = job(view);
        if (staged === undefined && canonical !== undefined) return;
        // Seed the canonical record even if an existing mirror is already up to date.
        const encoded = staged ?? source.getItem(STORAGE_KEY);
        if (encoded == null) return;
        const put = table.put(encoded, STORAGE_KEY);
        if (staged !== undefined)
          put.onsuccess = () => {
            try {
              previous = canonical ?? source.getItem(STORAGE_KEY);
              source.setItem(STORAGE_KEY, staged);
              mirrored = true;
            } catch (error) {
              abort(error);
            }
          };
      } catch (error) {
        abort(error);
      }
    };
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => {
      if (mirrored) {
        try {
          const storage = window.localStorage;
          if (storage.getItem(STORAGE_KEY) === staged) {
            if (previous === null) storage.removeItem(STORAGE_KEY);
            else storage.setItem(STORAGE_KEY, previous);
          }
        } catch {
          /* The prior IndexedDB snapshot is still authoritative. */
        }
      }
      reject(failure || tx.error || new Error("Ghi dữ liệu bị gián đoạn."));
    };
  });
}
export function fresh(now) {
  const state = createInitialState(getLogicalDateKey(new Date(now)));
  state.version = 2;
  return { state, timer: normalizeTimer(null, state.tags) };
}
export function readSnapshot(storage, now) {
  const raw = storage.getItem(STORAGE_KEY);
  const data = raw === null ? fresh(now).state : JSON.parse(raw);
  const date = new Date(now);
  const state = normalizeBackup(
    data,
    getLogicalDateKey(date),
    formatDateKey(date),
  );
  let timer = data.timer;
  if (raw && data.version !== 2 && !timer) {
    try {
      timer = JSON.parse(storage.getItem(LEGACY_TIMER));
    } catch {
      timer = null;
    }
  }
  return { state, timer: normalizeTimer(timer, state.tags) };
}
// Timers and earned rewards share one atomic localStorage write.
export function transact({ lock, clock, reduce, command }) {
  return lock((transactionStorage) => {
    const now = clock();
    let before;
    try {
      before = readSnapshot(transactionStorage, now);
    } catch (error) {
      if (!["importData", "resetAllData"].includes(command.type)) throw error;
      before = fresh(now);
    }
    const result = reduce(before, command, now);
    const encoded = JSON.stringify({ ...result.state, timer: result.timer });
    if (transactionStorage.getItem(STORAGE_KEY) !== encoded)
      transactionStorage.setItem(STORAGE_KEY, encoded);
    return result;
  });
}
