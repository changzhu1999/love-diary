// ===== 工具函数 =====

const MOODS = [
    { emoji: '😊', label: '开心', color: '#FFB6C1' },
    { emoji: '😍', label: '心动', color: '#FF6B8A' },
    { emoji: '😢', label: '难过', color: '#A0C4FF' },
    { emoji: '😡', label: '生气', color: '#FF6B6B' },
    { emoji: '🥰', label: '幸福', color: '#FFD93D' },
    { emoji: '😴', label: '平淡', color: '#B8B8FF' },
    { emoji: '🎉', label: '庆祝', color: '#FF9A76' },
];

const TAGS = ['纪念日', '旅行', '美食', '日常', '吵架和好', '惊喜', '礼物', '约会', '居家'];

function formatDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    const week = ['日', '一', '二', '三', '四', '五', '六'];
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 周${week[d.getDay()]}`;
}

function formatDateShort(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return `${d.getMonth() + 1}/${d.getDate()}`;
}

function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(d1, d2) {
    const date1 = new Date(d1 + 'T00:00:00');
    const date2 = new Date(d2 + 'T00:00:00');
    return Math.floor((date2 - date1) / (1000 * 60 * 60 * 24));
}

function diffDaysAnniversary(annDateStr, today) {
    const thisYear = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const annDate = new Date(annDateStr + 'T00:00:00');
    let target = new Date(thisYear.getFullYear(), annDate.getMonth(), annDate.getDate());

    if (target < thisYear) {
        target = new Date(thisYear.getFullYear() + 1, annDate.getMonth(), annDate.getDate());
    }

    const diffTime = target - thisYear;
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function debounce(fn, ms = 300) {
    let timer;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), ms);
    };
}

function compressImage(file, maxW = 1200, quality = 0.7) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let { width, height } = img;
                if (width > maxW) {
                    height = (height * maxW) / width;
                    width = maxW;
                }
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                canvas.toBlob((blob) => {
                    resolve({ blob, name: file.name, type: blob.type });
                }, 'image/jpeg', quality);
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}
