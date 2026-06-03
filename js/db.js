// ===== 数据库操作层 (基于 Dexie.js) =====

const db = new Dexie('LoveDiary');

db.version(1).stores({
    entries: '++id, author, date, mood, tags',
    anniversaries: '++id, title, date',
    settings: '&key'
});

// ===== Entries (日记) =====

async function saveEntry(entry) {
    entry.createdAt = entry.createdAt || Date.now();
    if (entry.id) {
        const id = entry.id;
        delete entry.id;
        await db.entries.update(id, entry);
        return id;
    }
    return await db.entries.add(entry);
}

async function getEntry(id) {
    return await db.entries.get(id);
}

async function getEntries(filters = {}) {
    let collection = db.entries.orderBy('date').reverse();
    let entries = await collection.toArray();

    if (filters.author) {
        entries = entries.filter(e => e.author === filters.author);
    }
    if (filters.mood) {
        entries = entries.filter(e => e.mood === filters.mood);
    }
    if (filters.tag) {
        entries = entries.filter(e => e.tags && e.tags.includes(filters.tag));
    }
    if (filters.month) {
        entries = entries.filter(e => e.date.startsWith(filters.month));
    }
    if (filters.year) {
        entries = entries.filter(e => e.date.startsWith(filters.year));
    }
    if (filters.search) {
        const q = filters.search.toLowerCase();
        entries = entries.filter(e =>
            (e.title && e.title.toLowerCase().includes(q)) ||
            (e.content && e.content.toLowerCase().includes(q))
        );
    }
    return entries;
}

async function deleteEntry(id) {
    await db.entries.delete(id);
}

async function getAllPhotos() {
    const entries = await db.entries.orderBy('date').reverse().toArray();
    const photos = [];
    for (const e of entries) {
        if (e.photos && e.photos.length) {
            for (const p of e.photos) {
                photos.push({ entryId: e.id, entryTitle: e.title, date: e.date, author: e.author, ...p });
            }
        }
    }
    return photos;
}

// ===== Anniversaries (纪念日) =====

async function saveAnniversary(ann) {
    if (ann.id) {
        const id = ann.id;
        delete ann.id;
        await db.anniversaries.update(id, ann);
        return id;
    }
    return await db.anniversaries.add(ann);
}

async function getAnniversaries() {
    return await db.anniversaries.toArray();
}

async function deleteAnniversary(id) {
    await db.anniversaries.delete(id);
}

// ===== Settings (设置) =====

async function getSetting(key, defaultValue = null) {
    const s = await db.settings.get(key);
    return s ? s.value : defaultValue;
}

async function setSetting(key, value) {
    await db.settings.put({ key, value });
}

// ===== Backup / Restore =====

async function exportAll() {
    const entries = await db.entries.toArray();
    const anniversaries = await db.anniversaries.toArray();
    const settings = await db.settings.toArray();

    // 将 Blob 照片转为 Base64
    const processed = await Promise.all(entries.map(async e => {
        if (e.photos && e.photos.length) {
            e.photos = await Promise.all(e.photos.map(async p => {
                if (p.data instanceof Blob) {
                    const b64 = await blobToBase64(p.data);
                    return { name: p.name, type: p.type, data: b64 };
                }
                return p;
            }));
        }
        return e;
    }));

    return { version: 1, exportedAt: new Date().toISOString(), entries: processed, anniversaries, settings };
}

async function importAll(data) {
    if (!data || data.version !== 1) throw new Error('无效的备份文件');

    await db.transaction('rw', db.entries, db.anniversaries, db.settings, async () => {
        await db.entries.clear();
        await db.anniversaries.clear();
        await db.settings.clear();

        for (const e of (data.entries || [])) {
            if (e.photos && e.photos.length) {
                e.photos = await Promise.all(e.photos.map(async p => {
                    const blob = await base64ToBlob(p.data, p.type);
                    return { name: p.name, type: p.type, data: blob };
                }));
            }
            delete e.id;
            await db.entries.add(e);
        }
        for (const a of (data.anniversaries || [])) {
            delete a.id;
            await db.anniversaries.add(a);
        }
        for (const s of (data.settings || [])) {
            await db.settings.put(s);
        }
    });
}

async function clearAll() {
    await db.transaction('rw', db.entries, db.anniversaries, db.settings, async () => {
        await db.entries.clear();
        await db.anniversaries.clear();
        await db.settings.clear();
    });
}

function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

function base64ToBlob(b64, type) {
    const parts = b64.split(',');
    const mime = parts[0].match(/:(.*?);/)[1];
    const bytes = atob(parts[1]);
    const arr = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    return new Blob([arr], { type: mime || type || 'image/jpeg' });
}
