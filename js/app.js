// ===== 应用主逻辑 =====

// 当前路由和状态
let currentRoute = 'home';
let currentFilters = {};
let editingEntryId = null;
let photoPreviewFiles = [];
let removedExistingPhotos = new Set();
let confirmCallback = null;
let lightboxPhotos = [];
let lightboxIdx = 0;

// ===== 初始化 =====
document.addEventListener('DOMContentLoaded', async () => {
    // 注册 Service Worker
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js');
    }

    // 底部导航事件
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const route = btn.dataset.route;
            if (route === 'write') {
                editingEntryId = null;
                photoPreviewFiles = [];
                removedExistingPhotos = new Set();
            }
            navigate(route);
        });
    });

    // 检查是否需要引导
    const onboarded = await getSetting('onboarded', false);
    if (!onboarded) {
        document.getElementById('onboarding').classList.remove('hidden');
        return;
    }

    // 检查密码
    const password = await getSetting('password', '');
    if (password) {
        document.getElementById('lock-screen').classList.remove('hidden');
        document.getElementById('lock-password').addEventListener('keydown', e => {
            if (e.key === 'Enter') unlock();
        });
        return;
    }

    // 一切就绪
    showApp();
});

function showApp() {
    document.getElementById('onboarding').classList.add('hidden');
    document.getElementById('lock-screen').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    navigate('home');
}

// ===== 引导 / 锁定 =====

async function finishOnboarding() {
    const password = document.getElementById('obo-password').value.trim();
    const me = document.getElementById('obo-me').value.trim() || '我';
    const her = document.getElementById('obo-her').value.trim() || '她';
    const together = document.getElementById('obo-together').value;

    if (!together) {
        alert('请选择在一起的日子 💕');
        return;
    }

    await setSetting('onboarded', true);
    await setSetting('password', password);
    await setSetting('me', me);
    await setSetting('her', her);
    await setSetting('meEmoji', '👦');
    await setSetting('herEmoji', '👧');
    await saveAnniversary({ title: '在一起', date: together, emoji: '💑', isRecurring: true });

    showApp();
}

async function unlock() {
    const input = document.getElementById('lock-password').value;
    const password = await getSetting('password', '');
    if (input === password) {
        showApp();
    } else {
        const err = document.getElementById('lock-error');
        err.classList.remove('hidden');
        document.getElementById('lock-password').value = '';
    }
}

// ===== 路由 =====

async function navigate(route, data = {}) {
    currentRoute = route;
    currentFilters = data.filters || {};
    editingEntryId = data.editId || null;

    // 更新 TabBar 高亮
    document.querySelectorAll('.nav-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.route === route);
    });

    const container = document.getElementById('view-container');
    const title = document.getElementById('top-title');

    switch (route) {
        case 'home':
            title.textContent = '我们的日记';
            container.innerHTML = await renderHome();
            break;
        case 'write':
            title.textContent = editingEntryId ? '编辑日记' : '写日记';
            container.innerHTML = await renderWrite();
            break;
        case 'photos':
            title.textContent = '照片墙';
            container.innerHTML = await renderPhotos();
            break;
        case 'dates':
            title.textContent = '纪念日';
            container.innerHTML = await renderDates();
            break;
        case 'settings':
            title.textContent = '设置';
            container.innerHTML = await renderSettings();
            break;
    }

    // 滚动到顶部
    container.scrollTop = 0;

    // 绑定视图事件
    bindViewEvents(route);
}

// ===== 首页 / 时间轴 =====

async function renderHome() {
    const me = await getSetting('me', '我');
    const her = await getSetting('her', '她');
    const meEmoji = await getSetting('meEmoji', '👦');
    const herEmoji = await getSetting('herEmoji', '👧');
    const anniversaries = await getAnniversaries();
    let entries = await getEntries(currentFilters);

    // 顶部摘要卡片
    let topHTML = '';
    if (anniversaries.length > 0) {
        const today = todayStr();
        const mainAnn = anniversaries[0];
        const totalDays = daysBetween(mainAnn.date, today);
        const upcoming = anniversaries
            .map(a => {
                const diff = diffDaysAnniversary(a.date, new Date());
                return { ...a, diff };
            })
            .filter(a => a.diff > 0)
            .sort((a, b) => a.diff - b.diff);

        topHTML = `
        <div class="summary-card">
            <div class="summary-main">
                <span class="summary-badge">💑 在一起</span>
                <span class="summary-days">${totalDays > 0 ? totalDays : 0}</span>
                <span class="summary-unit">天</span>
            </div>
            ${upcoming.length > 0 ? `
            <div class="summary-next">
                📅 下一个纪念日：<strong>${upcoming[0].title}</strong>
                还有 <strong>${upcoming[0].diff}</strong> 天
            </div>` : ''}
        </div>`;
    }

    // 筛选栏
    const activeMood = currentFilters.mood || '';
    const activeAuthor = currentFilters.author || '';
    const activeTag = currentFilters.tag || '';

    let filterHTML = `
    <div class="filter-bar">
        <select class="filter-select" onchange="setFilter('mood', this.value)">
            <option value="">😊 全部心情</option>
            ${MOODS.map(m => `<option value="${m.emoji}" ${activeMood === m.emoji ? 'selected' : ''}>${m.emoji} ${m.label}</option>`).join('')}
        </select>
        <select class="filter-select" onchange="setFilter('author', this.value)">
            <option value="">👤 全部作者</option>
            <option value="me" ${activeAuthor === 'me' ? 'selected' : ''}>${meEmoji} ${me}</option>
            <option value="her" ${activeAuthor === 'her' ? 'selected' : ''}>${herEmoji} ${her}</option>
        </select>
        <select class="filter-select" onchange="setFilter('tag', this.value)">
            <option value="">🏷️ 全部标签</option>
            ${TAGS.map(t => `<option value="${t}" ${activeTag === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
    </div>`;

    // 日记列表
    if (entries.length === 0) {
        return `
        ${topHTML}
        ${filterHTML}
        <div class="empty-state">
            <div class="empty-icon">📖</div>
            <p>还没有日记哦~</p>
            <p>点击下方 ✏️ 开始记录吧！</p>
        </div>`;
    }

    let entriesHTML = entries.map(e => {
        const authorLabel = e.author === 'her' ? her : me;
        const authorEmoji = e.author === 'her' ? herEmoji : meEmoji;
        const photoThumbs = e.photos && e.photos.length
            ? `<div class="card-photos">${e.photos.slice(0, 3).map(p => {
                const url = p.data instanceof Blob ? URL.createObjectURL(p.data) : p.data;
                return `<img src="${url}" alt="${p.name}" loading="lazy">`;
            }).join('')}${e.photos.length > 3 ? `<span class="more-photos">+${e.photos.length - 3}</span>` : ''}</div>`
            : '';
        return `
        <article class="entry-card" onclick="navigate('write', {editId: ${e.id}})">
            <div class="card-header">
                <span class="card-mood">${e.mood}</span>
                <span class="card-date">${formatDate(e.date)}</span>
                <span class="card-author" style="--author-color: ${e.author === 'her' ? '#FFB6C1' : '#A0C4FF'}">${authorEmoji} ${authorLabel}</span>
            </div>
            ${e.title ? `<h3 class="card-title">${escapeHtml(e.title)}</h3>` : ''}
            <p class="card-content">${escapeHtml(e.content || '').substring(0, 120)}${(e.content || '').length > 120 ? '...' : ''}</p>
            ${photoThumbs}
            ${e.tags && e.tags.length ? `<div class="card-tags">${e.tags.map(t => `<span class="tag">${t}</span>`).join('')}</div>` : ''}
        </article>`;
    }).join('');

    return topHTML + filterHTML + `<div class="entries-list">${entriesHTML}</div>`;
}

function setFilter(key, value) {
    if (value) {
        currentFilters[key] = value;
    } else {
        delete currentFilters[key];
    }
    navigate('home', { filters: currentFilters });
}

// ===== 写日记 =====

async function renderWrite() {
    let entry = { author: 'me', date: todayStr(), mood: '😊', title: '', content: '', tags: [], photos: [] };
    if (editingEntryId) {
        const saved = await getEntry(editingEntryId);
        if (saved) entry = saved;
    }

    const me = await getSetting('me', '我');
    const her = await getSetting('her', '她');
    const meEmoji = await getSetting('meEmoji', '👦');
    const herEmoji = await getSetting('herEmoji', '👧');

    const existingPhotos = (entry.photos || []).map((p, i) => {
        if (removedExistingPhotos.has(i)) return '';
        const url = p.data instanceof Blob ? URL.createObjectURL(p.data) : p.data;
        return `<div class="photo-preview-item" data-idx="${i}">
            <img src="${url}" alt="${p.name}"><button class="photo-remove" type="button" onclick="removeExistingPhoto(${i})">×</button>
        </div>`;
    }).join('');

    const newPhotoPreviews = photoPreviewFiles.map((f, i) => {
        const url = URL.createObjectURL(f.blob);
        return `<div class="photo-preview-item" data-new="${i}">
            <img src="${url}" alt="${f.name}"><button class="photo-remove" onclick="removeNewPhoto(${i})">×</button>
        </div>`;
    }).join('');

    return `
    <form id="entry-form" class="entry-form" onsubmit="submitEntry(event)">
        <!-- 作者选择 -->
        <div class="form-row author-toggle">
            <label class="author-option ${entry.author === 'me' ? 'active' : ''}" style="--author-color: #A0C4FF">
                <input type="radio" name="author" value="me" ${entry.author === 'me' ? 'checked' : ''}>
                <span>${meEmoji} ${me}</span>
            </label>
            <div class="author-or">💝</div>
            <label class="author-option ${entry.author === 'her' ? 'active' : ''}" style="--author-color: #FFB6C1">
                <input type="radio" name="author" value="her" ${entry.author === 'her' ? 'checked' : ''}>
                <span>${herEmoji} ${her}</span>
            </label>
        </div>

        <!-- 日期 -->
        <div class="form-row">
            <label class="form-label">📅 日期</label>
            <input type="date" name="date" class="input" value="${entry.date}" required>
        </div>

        <!-- 心情 -->
        <div class="form-row">
            <label class="form-label">😊 心情</label>
            <div class="mood-picker">
                ${MOODS.map(m => `
                <label class="mood-option ${entry.mood === m.emoji ? 'active' : ''}">
                    <input type="radio" name="mood" value="${m.emoji}" ${entry.mood === m.emoji ? 'checked' : ''}>
                    <span class="mood-emoji">${m.emoji}</span>
                    <span class="mood-label">${m.label}</span>
                </label>`).join('')}
            </div>
        </div>

        <!-- 标题 -->
        <div class="form-row">
            <label class="form-label">✏️ 标题</label>
            <input type="text" name="title" class="input" value="${escapeHtml(entry.title || '')}" placeholder="今天发生了什么有趣的事？" maxlength="100">
        </div>

        <!-- 正文 -->
        <div class="form-row">
            <label class="form-label">📝 正文</label>
            <textarea name="content" class="input textarea" rows="6" placeholder="记录今天的点点滴滴...">${entry.content || ''}</textarea>
        </div>

        <!-- 标签 -->
        <div class="form-row">
            <label class="form-label">🏷️ 标签</label>
            <div class="tag-picker">
                ${TAGS.map(t => `
                <label class="tag-option ${(entry.tags || []).includes(t) ? 'active' : ''}">
                    <input type="checkbox" name="tag_${t}" value="${t}" ${(entry.tags || []).includes(t) ? 'checked' : ''}>
                    ${t}
                </label>`).join('')}
            </div>
        </div>

        <!-- 照片 -->
        <div class="form-row">
            <label class="form-label">📷 照片</label>
            <div class="photo-upload-area">
                <div class="photo-previews" id="photo-previews">
                    ${existingPhotos}
                    ${newPhotoPreviews}
                </div>
                <label class="photo-add-btn">
                    <input type="file" accept="image/*" multiple onchange="handlePhotoSelect(event)" hidden>
                    ➕ 添加照片
                </label>
            </div>
        </div>

        <!-- 按钮 -->
        <div class="form-actions">
            ${editingEntryId ? `<button type="button" class="btn btn-danger" onclick="confirmDeleteEntry(${editingEntryId})">🗑️ 删除</button>` : ''}
            <button type="submit" class="btn btn-primary">💾 保存日记</button>
        </div>
    </form>`;
}

async function handlePhotoSelect(event) {
    const files = Array.from(event.target.files);
    for (const file of files) {
        const compressed = await compressImage(file);
        photoPreviewFiles.push(compressed);
    }
    navigate('write', { editId: editingEntryId });
}

function removeExistingPhoto(idx) {
    removedExistingPhotos.add(idx);
    navigate('write', { editId: editingEntryId });
}

function removeNewPhoto(idx) {
    photoPreviewFiles.splice(idx, 1);
    navigate('write', { editId: editingEntryId });
}

async function submitEntry(e) {
    e.preventDefault();
    const form = document.getElementById('entry-form');
    const fd = new FormData(form);

    // 处理已有照片：保留未被移除的
    let existingPhotos = [];
    if (editingEntryId) {
        const saved = await getEntry(editingEntryId);
        existingPhotos = (saved?.photos || []).filter((_, i) => !removedExistingPhotos.has(i));
    }

    // 新增照片
    const newPhotos = photoPreviewFiles.map(f => ({
        name: f.name,
        type: f.type,
        data: f.blob
    }));

    // 收集标签
    const tags = TAGS.filter(t => fd.get(`tag_${t}`));

    const entry = {
        id: editingEntryId,
        author: fd.get('author'),
        date: fd.get('date'),
        mood: fd.get('mood'),
        title: fd.get('title') || '',
        content: fd.get('content') || '',
        tags,
        photos: [...existingPhotos, ...newPhotos]
    };

    await saveEntry(entry);

    // 清理预览 URL
    photoPreviewFiles.forEach(f => URL.revokeObjectURL(URL.createObjectURL(f.blob)));
    photoPreviewFiles = [];
    editingEntryId = null;

    navigate('home');
}

async function confirmDeleteEntry(id) {
    showConfirm('确定要删除这篇日记吗？删除后无法恢复哦 😢', async () => {
        await deleteEntry(id);
        navigate('home');
    });
}

// ===== 照片墙 =====

async function renderPhotos() {
    const photos = await getAllPhotos();

    if (photos.length === 0) {
        return `
        <div class="empty-state">
            <div class="empty-icon">📷</div>
            <p>还没有照片哦~</p>
            <p>写日记时添加照片吧！</p>
        </div>`;
    }

    const meEmoji = await getSetting('meEmoji', '👦');
    const herEmoji = await getSetting('herEmoji', '👧');

    const galleryData = photos.map((p, i) => {
        const url = p.data instanceof Blob ? URL.createObjectURL(p.data) : p.data;
        return { url, entryId: p.entryId, entryTitle: p.entryTitle, date: p.date, author: p.author };
    });

    lightboxPhotos = galleryData;

    return `
    <div class="photo-grid">
        ${galleryData.map((p, i) => `
            <div class="photo-card" onclick="openLightbox(${i})" data-photo-idx="${i}">
                <img src="${p.url}" alt="${escapeHtml(p.entryTitle || '')}" loading="lazy">
                <div class="photo-card-info">
                    <span class="photo-card-date">${formatDateShort(p.date)}</span>
                    <span>${p.author === 'her' ? herEmoji : meEmoji}</span>
                </div>
            </div>`).join('')}
    </div>
    <!-- Lightbox -->
    <div id="lightbox" class="lightbox hidden" onclick="closeLightbox(event)">
        <button class="lightbox-close" onclick="closeLightbox()">✕</button>
        <button class="lightbox-prev" onclick="lightboxNav(-1)">‹</button>
        <img id="lightbox-img" src="" alt="">
        <button class="lightbox-next" onclick="lightboxNav(1)">›</button>
        <div class="lightbox-info" id="lightbox-info"></div>
    </div>`;
}

function openLightbox(idx) {
    lightboxIdx = idx;
    const lb = document.getElementById('lightbox');
    const img = document.getElementById('lightbox-img');
    const info = document.getElementById('lightbox-info');
    const data = lightboxPhotos[idx];
    img.src = data.url;
    info.innerHTML = `${data.entryTitle ? escapeHtml(data.entryTitle) : ''} · ${formatDateShort(data.date)}
        <br><a href="#" onclick="navigate('write',{editId:${data.entryId}});closeLightbox();">📝 查看日记</a>`;
    lb.classList.remove('hidden');
}

function closeLightbox(e) {
    if (e && e.target !== document.getElementById('lightbox') && e.target !== document.querySelector('.lightbox-close')) return;
    document.getElementById('lightbox').classList.add('hidden');
}

function lightboxNav(dir) {
    const data = lightboxPhotos;
    let idx = (lightboxIdx + dir + data.length) % data.length;
    openLightbox(idx);
}

// ===== 纪念日 =====

async function renderDates() {
    const anniversaries = await getAnniversaries();
    const today = new Date();

    let cardsHTML = '';
    if (anniversaries.length === 0) {
        cardsHTML = `
        <div class="empty-state">
            <div class="empty-icon">💕</div>
            <p>还没有纪念日哦~</p>
            <p>添加你们的专属纪念日吧！</p>
        </div>`;
    } else {
        // 排序：即将到来的在前
        const sorted = anniversaries.map(a => {
            const diff = diffDaysAnniversary(a.date, today);
            const total = a.date <= todayStr() ? daysBetween(a.date, todayStr()) : 0;
            return { ...a, diff, total };
        }).sort((a, b) => {
            // 本身就是今天的排最前
            if (a.diff === 0) return -1;
            if (b.diff === 0) return 1;
            return a.diff - b.diff;
        });

        const meEmoji = await getSetting('meEmoji', '👦');
        const herEmoji = await getSetting('herEmoji', '👧');
        const me = await getSetting('me', '我');
        const her = await getSetting('her', '她');

        cardsHTML = sorted.map(a => {
            const isToday = a.diff === 0;
            const isPast = a.diff < 0 && !a.isRecurring;
            const displayDays = isToday ? 0 : (a.isRecurring ? a.diff : (a.total || Math.abs(a.diff)));

            let subText;
            if (isToday) {
                subText = '🎉 就是今天！';
            } else if (a.isRecurring) {
                if (a.diff > 0) {
                    subText = `还有 <strong>${a.diff}</strong> 天`;
                } else {
                    subText = `今年已过 <strong>${Math.abs(a.diff)}</strong> 天`;
                }
            } else {
                subText = `已经 <strong>${a.total}</strong> 天了`;
            }

            return `
            <div class="ann-card ${isToday ? 'today' : ''}" onclick="editAnniversary(${a.id})">
                <span class="ann-emoji">${a.emoji || '💕'}</span>
                <div class="ann-info">
                    <strong class="ann-title">${escapeHtml(a.title)}</strong>
                    <span class="ann-date">${a.date}</span>
                    <span class="ann-sub">${subText}</span>
                </div>
                <button class="ann-delete" onclick="event.stopPropagation();confirmDeleteAnn(${a.id})">🗑️</button>
            </div>`;
        }).join('');
    }

    return `
    <div class="ann-list">${cardsHTML}</div>
    <div class="form-section">
        <h3>➕ 添加纪念日</h3>
        <form class="ann-form" onsubmit="submitAnniversary(event)">
            <input type="text" name="ann-title" class="input" placeholder="名称（如：初吻💋）" required>
            <input type="date" name="ann-date" class="input" required>
            <div class="form-row-inline">
                <input type="text" name="ann-emoji" class="input" placeholder="图标 emoji" value="💕" maxlength="4">
                <label class="checkbox-label"><input type="checkbox" name="ann-recurring" checked> 每年循环</label>
            </div>
            <button type="submit" class="btn btn-primary">💾 保存</button>
        </form>
    </div>`;
}

async function submitAnniversary(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    await saveAnniversary({
        title: fd.get('ann-title'),
        date: fd.get('ann-date'),
        emoji: fd.get('ann-emoji') || '💕',
        isRecurring: !!fd.get('ann-recurring')
    });
    navigate('dates');
}

async function confirmDeleteAnn(id) {
    showConfirm('确定删除这个纪念日吗？', async () => {
        await deleteAnniversary(id);
        navigate('dates');
    });
}

async function editAnniversary(id) {
    // 暂时简化为删除+重新添加（后续可优化为编辑模式）
}

// ===== 设置 =====

async function renderSettings() {
    const me = await getSetting('me', '我');
    const her = await getSetting('her', '她');
    const meEmoji = await getSetting('meEmoji', '👦');
    const herEmoji = await getSetting('herEmoji', '👧');
    const hasPassword = !!(await getSetting('password', ''));
    const entryCount = await db.entries.count();
    const photoCount = (await getAllPhotos()).length;
    const annCount = (await db.anniversaries.count());

    return `
    <div class="settings-list">
        <!-- 存储统计 -->
        <div class="settings-section">
            <h3>📊 数据统计</h3>
            <div class="stat-grid">
                <div class="stat-item"><span class="stat-num">${entryCount}</span><span class="stat-label">日记</span></div>
                <div class="stat-item"><span class="stat-num">${photoCount}</span><span class="stat-label">照片</span></div>
                <div class="stat-item"><span class="stat-num">${annCount}</span><span class="stat-label">纪念日</span></div>
            </div>
        </div>

        <!-- 双人信息 -->
        <div class="settings-section">
            <h3>👫 双人信息</h3>
            <form onsubmit="saveProfile(event)">
                <div class="form-row-inline">
                    <input type="text" name="me-emoji" class="input" value="${meEmoji}" style="width:60px" maxlength="4">
                    <input type="text" name="me-name" class="input" value="${escapeHtml(me)}" placeholder="你的名字">
                </div>
                <div class="form-row-inline">
                    <input type="text" name="her-emoji" class="input" value="${herEmoji}" style="width:60px" maxlength="4">
                    <input type="text" name="her-name" class="input" value="${escapeHtml(her)}" placeholder="她的名字">
                </div>
                <button type="submit" class="btn btn-outline">💾 保存信息</button>
            </form>
        </div>

        <!-- 密码 -->
        <div class="settings-section">
            <h3>🔐 安全</h3>
            <form onsubmit="savePassword(event)">
                <input type="password" name="new-password" class="input" placeholder="${hasPassword ? '修改密码（留空则不修改）' : '设置访问密码'}" autocomplete="new-password">
                <button type="submit" class="btn btn-outline">${hasPassword ? '🔒 修改密码' : '🔒 设置密码'}</button>
            </form>
            ${hasPassword ? '<p class="hint-text">已设置密码保护 🔒</p>' : '<p class="hint-text">⚠️ 未设置密码，任何人打开都能看到</p>'}
        </div>

        <!-- 数据管理 -->
        <div class="settings-section">
            <h3>💾 数据管理</h3>
            <div class="btn-group">
                <button class="btn btn-outline" onclick="exportData()">📤 导出备份</button>
                <button class="btn btn-outline" onclick="document.getElementById('import-file').click()">📥 导入备份</button>
                <input type="file" id="import-file" accept=".json" hidden onchange="importData(event)">
                <button class="btn btn-danger" onclick="confirmClearAll()">🗑️ 清空所有数据</button>
            </div>
        </div>
    </div>`;
}

async function saveProfile(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const meEmoji = fd.get('me-emoji') || '👦';
    const me = fd.get('me-name') || '我';
    const herEmoji = fd.get('her-emoji') || '👧';
    const her = fd.get('her-name') || '她';
    await setSetting('meEmoji', meEmoji);
    await setSetting('me', me);
    await setSetting('herEmoji', herEmoji);
    await setSetting('her', her);
    alert('已保存 ✅');
    navigate('settings');
}

async function savePassword(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const pw = fd.get('new-password');
    if (pw) {
        await setSetting('password', pw);
        alert('密码已更新 🔒');
    }
    navigate('settings');
}

async function exportData() {
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `love-diary-backup-${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    alert('导出成功 ✅');
}

async function importData(event) {
    const file = event.target.files[0];
    if (!file) return;
    showConfirm('导入将覆盖当前所有数据，确定继续吗？', async () => {
        try {
            const text = await file.text();
            const data = JSON.parse(text);
            await importAll(data);
            alert('导入成功 ✅');
            navigate('home');
        } catch (err) {
            alert('导入失败：文件格式不正确 😢');
        }
    });
}

async function confirmClearAll() {
    showConfirm('⚠️ 确定要清空所有数据吗？这个操作不可恢复！建议先导出备份。', async () => {
        await clearAll();
        alert('数据已清空');
        navigate('home');
    });
}

// ===== 确认对话框 =====

function showConfirm(msg, callback) {
    document.getElementById('confirm-msg').textContent = msg;
    document.getElementById('confirm-dialog').classList.remove('hidden');
    confirmCallback = callback;
    document.getElementById('confirm-ok').onclick = () => {
        closeConfirm();
        if (confirmCallback) confirmCallback();
    };
}

function closeConfirm() {
    document.getElementById('confirm-dialog').classList.add('hidden');
    confirmCallback = null;
}

// ===== 视图事件绑定 =====

function bindViewEvents(route) {
    if (route === 'photos') {
        // Lightbox 键盘导航
        document.addEventListener('keydown', handleLightboxKey);
    }

    // 作者切换视觉效果
    if (route === 'write') {
        document.querySelectorAll('.author-option').forEach(opt => {
            opt.addEventListener('click', function () {
                document.querySelectorAll('.author-option').forEach(o => o.classList.remove('active'));
                this.classList.add('active');
            });
        });
    }
}

function handleLightboxKey(e) {
    const lb = document.getElementById('lightbox');
    if (!lb || lb.classList.contains('hidden')) return;
    if (e.key === 'Escape') lb.classList.add('hidden');
    if (e.key === 'ArrowLeft') lightboxNav(-1);
    if (e.key === 'ArrowRight') lightboxNav(1);
}
