import localforage from "localforage";
const store = (name) =>
  localforage.createInstance({
    name: "Folio",
    storeName: name,
    driver: localforage.INDEXEDDB,
  });
const documents = store("documents"),
  files = store("files");
export function newRecord(id, name, ext, size) {
  return {
    id,
    name,
    ext,
    size,
    updated: Date.now(),
    recent: true,
    pinned: false,
    progress: 0,
    position: { page: 0 },
    marks: [],
  };
}
export async function listRecords() {
  const records = [];
  await documents.iterate((v) => {
    records.push(v);
  });
  return records.sort((a, b) => b.updated - a.updated);
}
export const save = (record) =>
  documents.setItem(record.id, JSON.parse(JSON.stringify(record)));
export const getFile = (id) => files.getItem(id);
export async function cacheFile(record, file) {
  if (!(await files.keys()).includes(record.id))
    await files.setItem(record.id, file);
  await save(record);
}
export async function forget(record) {
  record.recent = false;
  if (record.pinned || record.marks.length) await save(record);
  else {
    await documents.removeItem(record.id);
    await files.removeItem(record.id);
  }
}
