const DATABASE_NAME = 'spaceee-history';
const DATABASE_VERSION = 1;
const SPACE_STORE = 'spaces';
const GENERATION_STORE = 'generations';

let databasePromise;

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error('History storage was interrupted.'));
  });
}

export function openSpaceHistory() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Local history is unavailable in this browser.'));
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(SPACE_STORE)) database.createObjectStore(SPACE_STORE, {keyPath: 'id'});
        if (!database.objectStoreNames.contains(GENERATION_STORE)) {
          const generations = database.createObjectStore(GENERATION_STORE, {keyPath: 'id'});
          generations.createIndex('spaceId', 'spaceId');
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {database.close(); databasePromise = null;};
        resolve(database);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Close other Spaceee tabs and try again.'));
    }).catch(error => {databasePromise = null; throw error;});
  }
  return databasePromise;
}

export async function listSpaces() {
  const database = await openSpaceHistory();
  const records = await requestResult(database.transaction(SPACE_STORE).objectStore(SPACE_STORE).getAll());
  return records.filter(space => typeof space?.id === 'string')
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function listGenerations(spaceId) {
  const database = await openSpaceHistory();
  const index = database.transaction(GENERATION_STORE).objectStore(GENERATION_STORE).index('spaceId');
  const records = await requestResult(index.getAll(spaceId));
  return records.filter(item => item?.spaceId === spaceId && Number.isInteger(item.version))
    .sort((a, b) => a.version - b.version);
}

export async function saveSpaceVersion(space, generation) {
  const database = await openSpaceHistory();
  const transaction = database.transaction([SPACE_STORE, GENERATION_STORE], 'readwrite');
  const done = transactionDone(transaction);
  transaction.objectStore(SPACE_STORE).put(space);
  transaction.objectStore(GENERATION_STORE).put(generation);
  await done;
}

export async function renameSpace(spaceId, title) {
  const database = await openSpaceHistory();
  const current = await requestResult(database.transaction(SPACE_STORE).objectStore(SPACE_STORE).get(spaceId));
  if (!current) return false;
  const transaction = database.transaction(SPACE_STORE, 'readwrite');
  const done = transactionDone(transaction);
  transaction.objectStore(SPACE_STORE).put({...current, title: title.trim().slice(0, 80), updatedAt: new Date().toISOString()});
  await done;
  return true;
}

export async function deleteSpace(spaceId) {
  const database = await openSpaceHistory();
  const transaction = database.transaction([SPACE_STORE, GENERATION_STORE], 'readwrite');
  const done = transactionDone(transaction);
  transaction.objectStore(SPACE_STORE).delete(spaceId);
  const cursorRequest = transaction.objectStore(GENERATION_STORE).index('spaceId').openKeyCursor(spaceId);
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (cursor) {
      transaction.objectStore(GENERATION_STORE).delete(cursor.primaryKey);
      cursor.continue();
    }
  };
  await done;
}

export function titleForSpace(userRequest, materialIds = []) {
  const request = typeof userRequest === 'string' ? userRequest.trim().replace(/\s+/g, ' ') : '';
  if (request) return request.slice(0, 60);
  return materialIds.length ? `Space with ${materialIds.slice(0, 2).join(' + ')}` : 'Untitled Space';
}
