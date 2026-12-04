// ==========================================
// KONFIGURASI API SERVERLESS
// ==========================================
const API_URLS = {
    settings: 'https://api.agenticaicenter.id/settings.php',
    styles: 'https://api.agenticaicenter.id/styles.php',
    tickets: 'https://api.agenticaicenter.id/tickets.php',
    upload: 'https://api.agenticaicenter.id/upload.php',
    yorai: 'https://api.agenticaicenter.id/yorai.php'
};

const FALLBACK_B64 = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MDAiIGhlaWdodD0iNDAwIj48cmVjdCB3aWR0aD0iNDAwIiBoZWlnaHQ9IjQwMCIgZmlsbD0iIzFjMWYyOCIvPjx0ZXh0IHg9IjUwJSIgeT0iNTAlIiBmb250LWZhbWlseT0ic2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNCIgZmlsbD0iIzY2NiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgYWxpZ25tZW50LWJhc2VsaW5lPSJtaWRkbGUiPk5vIEltYWdlPC90ZXh0Pjwvc3ZnPg==";

window.imgError = function(img) {
    img.onerror = null; 
    img.src = FALLBACK_B64;
};

let appSettings = {
    apiKey: '',
    apiBaseUrl: 'https://yorai.id/api/v1',
    aiModel: 'gpt-image-2-5-sunburst'
};
let availableStyles = {};
let selectedStyleId = null;
let selectedOptions = {};
let pbVideoStream = null;
let pbCapturedBase64 = null;
let html5QrcodeScanner = null;
let currentFacingMode = "user";

const AppState = {
    selectedStyle: null,
    selectedStyleOptions: [],
    ticketToken: null,
    captureImageURL: null
};

// ==========================================
// INISIALISASI UTAMA
// ==========================================
function initApp() {
    const isAdmin = window.location.href.toLowerCase().includes('admin') || document.querySelector('.admin-dashboard') !== null || !document.getElementById('screen-welcome');
    if (!isAdmin) { 
        loadSettings().then(() => loadStyles()); 
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}

async function loadSettings() {
    try {
        const response = await fetch(API_URLS.settings);
        if (response.ok) {
            const data = await response.json();
            appSettings = { ...appSettings, ...data };
        }
    } catch (error) { console.error("Gagal load settings:", error); }
}

async function loadStyles() {
    try {
        const response = await fetch(API_URLS.styles);
        if (response.ok) availableStyles = await response.json();
    } catch (error) { console.warn("Gagal terhubung ke API Styles."); } 
    finally { initHeroAnimation(); renderStyleOptions(); }
}

function getImageUrl(path) {
    if (!path) return FALLBACK_B64;
    if (path.startsWith('http')) return path;
    if (path.startsWith('/')) return path; 
    if (path.startsWith('assets/')) return `/${path}`; 
    return `https://api.agenticaicenter.id/${path}`;
}

// ==========================================
// FUNGSI GLOBAL & NAVIGASI
// ==========================================
window.switchScreen = (screenId) => {
    document.querySelectorAll('section[id^="screen-"]').forEach(s => s.classList.add('screen-hidden'));
    const target = document.getElementById(screenId);
    if (target) target.classList.remove('screen-hidden');
};

window.initQRScanner = () => {
    if (html5QrcodeScanner) return; 
    const qrNode = document.getElementById('qr-reader');
    if (!qrNode) return;
    
    html5QrcodeScanner = new Html5QrcodeScanner("qr-reader", { fps: 10, qrbox: { width: 250, height: 250 } }, false);
    
    html5QrcodeScanner.render((decodedText) => {
        document.getElementById('token-input').value = decodedText;
        window.submitToken();
    }, (error) => {});

    const applyCorrectMirror = () => {
        const currentVideo = document.querySelector('#qr-reader video');
        const selectEl = document.querySelector('#qr-reader select');
        if (!currentVideo) return;
        
        const selectedText = selectEl ? selectEl.options[selectEl.selectedIndex]?.text.toLowerCase() : '';
        const isBack = selectedText.includes('back') || selectedText.includes('environment');

        if (isBack) {
            currentVideo.style.setProperty('transform', 'scaleX(1)', 'important');
        } else {
            currentVideo.style.setProperty('transform', 'scaleX(-1)', 'important');
        }
    };

    setTimeout(applyCorrectMirror, 500);
    setTimeout(applyCorrectMirror, 1200);
    setTimeout(applyCorrectMirror, 2000);

    setTimeout(() => {
        const selectEl = document.querySelector('#qr-reader select');
        if (selectEl) {
            selectEl.addEventListener('change', () => {
                setTimeout(applyCorrectMirror, 300);
                setTimeout(applyCorrectMirror, 800);
            });
        }
    }, 600);
};

window.cancelTokenScreen = () => {
    window.switchScreen('screen-welcome'); 
    if (html5QrcodeScanner) { html5QrcodeScanner.clear(); html5QrcodeScanner = null; }
};

window.submitToken = () => {
    const token = document.getElementById('token-input')?.value.trim();
    if (token) validateTicket(token);
    else { const err = document.getElementById('token-error'); if (err) err.innerText = "Masukkan kode tiket terlebih dahulu!"; }
};

window.selectSubOption = (groupId, choiceValue, element, dependsOn) => {
    selectedOptions[groupId] = choiceValue;
    
    const container = document.getElementById(`choices-container-${groupId}`);
    if (container) {
        container.querySelectorAll('.choice-card').forEach(el => el.classList.remove('border-booth-accent', 'bg-blue-50', 'ring-2', 'ring-booth-accent'));
    }
    element.classList.add('border-booth-accent', 'bg-blue-50', 'ring-2', 'ring-booth-accent');

    const styleData = availableStyles[selectedStyleId];
    if (styleData && styleData.options) {
        styleData.options.forEach(optGroup => {
            if (optGroup.depends_on === groupId) {
                const childGroupDiv = document.querySelector(`.opt-group-${optGroup.id}`);
                if (childGroupDiv) {
                    childGroupDiv.style.display = 'block'; 
                    childGroupDiv.querySelectorAll('.choice-card').forEach(card => {
                        if (card.getAttribute('data-parent-val') === choiceValue) {
                            card.classList.remove('hidden');
                        } else {
                            card.classList.add('hidden');
                            const oldVal = card.getAttribute('data-value');
                            if (selectedOptions[optGroup.id] === oldVal) delete selectedOptions[optGroup.id];
                        }
                    });
                }
            }
        });
    }

    let targetImageToDisplay = null;
    const defaultCoverImg = getImageUrl(styleData.cover);
    
    if (styleData && styleData.options) {
        styleData.options.forEach(optGroup => {
            if (optGroup.id === groupId) {
                const chosenItem = optGroup.choices.find(c => c.value === choiceValue);
                if (chosenItem && chosenItem.img && chosenItem.img.trim() !== '') {
                    targetImageToDisplay = getImageUrl(chosenItem.img);
                }
            }
        });
    }

    const previewImgElement = document.getElementById('integrated-preview-img');
    if (previewImgElement) {
        previewImgElement.style.opacity = '0';
        setTimeout(() => {
            previewImgElement.src = targetImageToDisplay ? targetImageToDisplay : defaultCoverImg;
            previewImgElement.style.opacity = '1';
        }, 150);
    }

    checkReadyStatus(styleData);
};

function checkReadyStatus(styleData) {
    let isComplete = true;
    let selectedArr = [];
    if (styleData && styleData.options && styleData.options.length > 0) {
        styleData.options.forEach(optGroup => {
            let shouldShow = true;
            if (optGroup.depends_on) {
                const parentVal = selectedOptions[optGroup.depends_on];
                if (!parentVal) shouldShow = false;
            }
            if (shouldShow) {
                if (!optGroup.optional && !selectedOptions[optGroup.id]) {
                    isComplete = false;
                } else if (selectedOptions[optGroup.id]) {
                    selectedArr.push(selectedOptions[optGroup.id]);
                }
            }
        });
    }
    const btnNext = document.getElementById('btn-next-integrated');
    if (btnNext) {
        btnNext.disabled = !isComplete;
        if (isComplete) {
            btnNext.classList.remove('opacity-50');
            AppState.selectedStyle = selectedStyleId;
            AppState.selectedStyleOptions = selectedArr;
        } else {
            btnNext.classList.add('opacity-50');
            AppState.selectedStyleOptions = [];
        }
    }
}

function initHeroAnimation() {
    const leftContainer = document.getElementById('welcome-gallery-left');
    const rightContainer = document.getElementById('welcome-gallery-right');
    if (!leftContainer || !rightContainer) return;
    leftContainer.innerHTML = ''; rightContainer.innerHTML = '';
    let styleKeys = Object.keys(availableStyles);
    
    if (styleKeys.length === 0) return;
    if (styleKeys.length > 10) styleKeys = styleKeys.slice(0, 10);
    const imagesToRender = [...styleKeys, ...styleKeys, ...styleKeys];

    imagesToRender.forEach((key, index) => {
        const style = availableStyles[key];
        const imgSrc = getImageUrl(style.cover);
        const imgHtml = `<img src="${imgSrc}" onerror="window.imgError(this)" class="w-full h-[280px] object-cover rounded-2xl border-4 border-white shadow-xl mb-4">`;

        if (index % 2 === 0) leftContainer.innerHTML += imgHtml;
        else rightContainer.innerHTML += imgHtml;
    });
}

function renderStyleOptions() {
    const container = document.getElementById('style-list-container');
    if (!container) return;
    container.innerHTML = "";

    if (Object.keys(availableStyles).length === 0) {
        container.innerHTML = `<div class="p-6 text-center"><p class="text-sm text-slate-400">Belum ada gaya yang tersedia.</p></div>`;
        return;
    }

    let isFirst = true;

    for (const [id, style] of Object.entries(availableStyles)) {
        const imgSrc = getImageUrl(style.cover);
        const div = document.createElement('div');
        
        div.className = 'style-card cursor-pointer p-4 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 transition-all flex items-center gap-5 group shadow-sm';
        
        div.innerHTML = `
            <div class="w-[90px] h-[90px] shrink-0 overflow-hidden rounded-xl shadow-sm border border-slate-100 bg-slate-100">
                <img src="${imgSrc}" onerror="window.imgError(this)" class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110">
            </div>
            <div class="flex-1 min-w-0">
                <h3 class="font-black text-slate-800 text-[19px] mb-1 group-hover:text-booth-accent transition-colors truncate">${style.name}</h3>
                <p class="text-[13px] text-slate-500 leading-snug line-clamp-2">${style.description || 'Gaya Interaktif'}</p>
            </div>
        `;
        
        div.onclick = () => {
            selectedStyleId = id;
            selectedOptions = {}; 
            
            document.querySelectorAll('.style-card').forEach(el => {
                el.classList.remove('border-booth-accent', 'ring-2', 'ring-booth-accent', 'bg-blue-50', 'shadow-md');
                el.querySelector('h3').classList.remove('text-booth-accent');
            });
            
            div.classList.add('border-booth-accent', 'ring-2', 'ring-booth-accent', 'bg-blue-50', 'shadow-md');
            div.querySelector('h3').classList.add('text-booth-accent');

            const previewImg = document.getElementById('integrated-preview-img');
            const previewName = document.getElementById('integrated-preview-name');
            const previewDesc = document.getElementById('integrated-preview-desc');

            if (previewImg) { 
                previewImg.onerror = function(){ window.imgError(this) }; 
                previewImg.style.opacity = '0';
                previewImg.style.objectPosition = 'center center'; 
                setTimeout(() => {
                    previewImg.src = imgSrc; 
                    previewImg.style.opacity = '1';
                }, 100);
            }
            if (previewName) previewName.innerText = style.name;
            if (previewDesc) previewDesc.innerText = style.description || style.prompt_template;

            renderSubStyleForm(style);
            checkReadyStatus(style);
        };
        
        container.appendChild(div);

        if (isFirst) {
            setTimeout(() => div.click(), 50);
            isFirst = false;
        }
    }
}

function renderSubStyleForm(styleData) {
    let formContainer = document.getElementById('integrated-options-wrapper');
    if (!formContainer) return;
    
    formContainer.innerHTML = ''; 
    if (!styleData.options || styleData.options.length === 0) return;

    const innerForm = document.createElement('div');
    innerForm.className = 'mt-6 flex flex-col gap-8'; 

    styleData.options.forEach(optGroup => {
        const groupDiv = document.createElement('div');
        groupDiv.className = `opt-group-${optGroup.id}`;
        if (optGroup.depends_on) groupDiv.style.display = 'none';

        let choicesHtml = '';
        optGroup.choices.forEach(choice => {
            const dependsAttr = choice.parent_value ? `data-parent-val="${choice.parent_value}"` : '';
            const hideClass = choice.parent_value ? 'hidden' : '';
            const optImg = choice.img ? getImageUrl(choice.img) : FALLBACK_B64;
            const itemValue = choice.value || choice.label;

            choicesHtml += `
                <div class="choice-card ${hideClass} cursor-pointer p-2 pb-3 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 flex flex-col items-center gap-2 transition-all group shadow-sm"
                     ${dependsAttr} data-value="${itemValue}"
                     onclick="window.selectSubOption('${optGroup.id}', '${itemValue}', this, '${optGroup.depends_on || ''}')">
                    <div class="w-full aspect-square rounded-xl overflow-hidden shrink-0 relative bg-slate-100 border border-slate-100">
                        <img src="${optImg}" onerror="window.imgError(this)" class="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-110">
                    </div>
                    <div class="px-1 text-center w-full mt-1">
                        <h4 class="font-bold text-[14px] text-slate-700 leading-tight break-words group-hover:text-booth-accent transition-colors">${choice.label}</h4>
                    </div>
                </div>
            `;
        });

        groupDiv.innerHTML = `
            <div class="flex items-center gap-2 mb-4">
                <span class="w-6 h-6 rounded-full bg-yellow-100 text-yellow-600 flex items-center justify-center text-xs font-bold font-mono border border-yellow-200 shadow-sm">!</span>
                <h3 class="font-bold text-slate-800 uppercase tracking-wider text-xs">${optGroup.label} ${optGroup.optional ? '(Opsional)' : ''}</h3>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-3 gap-4" id="choices-container-${optGroup.id}">${choicesHtml}</div>
        `;
        innerForm.appendChild(groupDiv);
    });
    
    formContainer.appendChild(innerForm);
}

// ==========================================
// VALIDASI TIKET & KAMERA UTAMA
// ==========================================
async function validateTicket(token) {
    const errEl = document.getElementById('token-error');
    if (errEl) errEl.innerText = "Memvalidasi tiket...";
    try {
        const response = await fetch(`${API_URLS.tickets}?action=validate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token }) });
        const data = await response.json();
        if (data.success) {
            AppState.ticketToken = token;
            if (errEl) errEl.innerText = "";
            
            if (html5QrcodeScanner) { 
                html5QrcodeScanner.clear().catch(e => console.error(e)); 
                html5QrcodeScanner = null; 
            }
            
            window.switchScreen('screen-capture');
            setTimeout(() => {
                if (typeof initCamera === 'function') initCamera();
            }, 500); 

        } else { if (errEl) errEl.innerText = "Tiket tidak valid atau sudah terpakai."; }
    } catch (error) { if (errEl) errEl.innerText = "Gagal terhubung ke server API."; }
}

// ==========================================
// HELPER UTILITAS AI & UPLOAD
// ==========================================
function dataURItoBlob(dataURI) {
    const byteString = atob(dataURI.split(',')[1]);
    const mimeString = dataURI.split(',')[0].split(':')[1].split(';')[0];
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) { ia[i] = byteString.charCodeAt(i); }
    return new Blob([ab], { type: mimeString });
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function showResultScreen(aiHostedUrl, originalImageBase64, originalHostedUrl) {
    document.getElementById('result-original-img').src = originalImageBase64;
    document.getElementById('result-final-img').src = aiHostedUrl;

    document.getElementById('qrcode-original').innerHTML = "";
    document.getElementById('qrcode-ai').innerHTML = "";

    new QRCode(document.getElementById('qrcode-original'), { text: originalHostedUrl, width: 120, height: 120 });
    new QRCode(document.getElementById('qrcode-ai'), { text: aiHostedUrl, width: 120, height: 120 });

    window.switchScreen('screen-result');
}

async function generateWithYorAI(baseUrl, apiKey, modelSlug, promptText, originalImageUrl, updateProgress) {
    const cleanModel = (modelSlug || 'gpt-image-2-5-sunburst').trim().replace('2.5', '2-5');
    const idempotencyKey = `pb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    // 1. Buat Job via Proxy Server
    updateProgress(35, "Mengirim permintaan ke YorAI (1K)...");
    const createRes = await fetch(API_URLS.yorai, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            action: 'create',
            apiKey: apiKey,
            baseUrl: baseUrl,
            model: cleanModel,
            prompt: promptText,
            imageUrl: originalImageUrl,
            idempotencyKey: idempotencyKey
        })
    });

    const createText = await createRes.text();
    let jobData = {};
    try {
        jobData = JSON.parse(createText);
    } catch (e) {
        throw new Error(`Respon server (create) bukan JSON (HTTP ${createRes.status}): ${createText.slice(0, 180)}`);
    }

    if (!createRes.ok || jobData.error) {
        const msg = jobData?.error?.message || jobData?.message || `HTTP ${createRes.status}`;
        throw new Error(`YorAI menolak request: ${msg}`);
    }

    const jobId = jobData.id;
    if (!jobId) throw new Error("ID Job dari YorAI tidak ditemukan.");
    console.log("[YorAI] Job dibuat:", jobId, "| Status awal:", jobData.status);

    // 2. Polling status job setiap 1.5 detik (batas tunggu 4 menit)
    let currentJob = jobData;
    const startedAt = Date.now();
    const maxWaitMs = 240000; // 4 menit
    let attempt = 0;

    while (currentJob.status !== 'succeeded') {
        const status = String(currentJob.status || '').toLowerCase();

        if (status === 'failed' || status === 'canceled' || status === 'cancelled' || status === 'expired') {
            throw new Error(currentJob?.error?.message || `Proses AI berakhir dengan status: ${status}`);
        }
        if (Date.now() - startedAt >= maxWaitMs) {
            throw new Error(`Waktu tunggu habis (>4 menit). Status terakhir: "${currentJob.status || 'kosong'}" (Job ID: ${jobId})`);
        }

        const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
        const pct = Math.min(82, 40 + Math.round((elapsedSec / 90) * 42));
        const statusLabel = status === 'running'
            ? `AI sedang melukis gayamu... (${elapsedSec} dtk)`
            : `Antrean YorAI [${status || 'cek'}]... (${elapsedSec} dtk)`;
        updateProgress(pct, statusLabel);

        await sleep(1500);
        attempt++;

        const pollRes = await fetch(API_URLS.yorai, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'status',
                apiKey: apiKey,
                baseUrl: baseUrl,
                jobId: jobId
            })
        });

        const pollText = await pollRes.text();
        let pollData = {};
        try {
            pollData = JSON.parse(pollText);
        } catch (e) {
            throw new Error(`Respon polling bukan JSON (HTTP ${pollRes.status}): ${pollText.slice(0, 180)}`);
        }

        if (!pollRes.ok || pollData.error) {
            const msg = pollData?.error?.message || pollData?.message || `HTTP ${pollRes.status}`;
            throw new Error(`Gagal memantau status job: ${msg}`);
        }

        if (!pollData.status) {
            console.warn("[YorAI] Respon status tidak memiliki field status:", pollData);
            throw new Error(`Format respon status YorAI tidak dikenali: ${pollText.slice(0, 180)}`);
        }

        if (pollData.status !== currentJob.status || attempt % 5 === 0) {
            console.log(`[YorAI] Polling #${attempt} (${elapsedSec}s) -> status:`, pollData.status);
        }
        currentJob = pollData;
    }

    const outputUrl = currentJob.outputs && currentJob.outputs[0] && currentJob.outputs[0].url;
    if (!outputUrl) throw new Error("Job selesai, namun URL gambar hasil kosong.");

    // 3. Simpan langsung hasil AI di server (hasil_foto/) tanpa ping-pong Base64
    updateProgress(88, "Menyimpan gambar hasil AI di server...");
    const dlRes = await fetch(API_URLS.yorai, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            action: 'download',
            apiKey: apiKey,
            fileUrl: outputUrl
        })
    });

    const dlText = await dlRes.text();
    let dlData = {};
    try {
        dlData = JSON.parse(dlText);
    } catch (e) {
        throw new Error(`Respon download bukan JSON (HTTP ${dlRes.status}): ${dlText.slice(0, 180)}`);
    }

    if (!dlRes.ok || !dlData.success || (!dlData.url && !dlData.image)) {
        const msg = dlData?.error?.message || `HTTP ${dlRes.status}`;
        throw new Error(`Gagal mengambil file hasil: ${msg}`);
    }

    // Jika yorai.php terbaru langsung mengembalikan URL publik, skip upload ulang
    if (dlData.url) {
        return { hostedUrl: dlData.url };
    }
    // Fallback jika yorai.php lama masih mengembalikan Base64
    return { finalImage: dlData.image, isUrl: false };
}

// ==========================================
// PROSES AI & UPLOAD
// ==========================================
window.processAI = async function() {
    document.getElementById('capture-decision')?.classList.add('hidden');
    
    const pbCapturedBase64 = AppState.captureImageURL;
    document.getElementById('review-blurred-img').src = pbCapturedBase64;
    
    const updateProgress = (pct, txt) => {
        document.getElementById('ai-progress-bar').style.width = `${pct}%`;
        document.getElementById('ai-progress-text').innerText = `${pct}%`;
        document.getElementById('ai-status-text').innerText = txt;
    };

    try {
        updateProgress(10, "Verifikasi API Key...");
        if (!appSettings.apiKey) throw new Error("API Key belum diatur di Admin Panel!");

        updateProgress(18, "Menganalisis gaya yang dipilih...");
        const styleData = availableStyles[AppState.selectedStyle];
        let finalPrompt = styleData.prompt_template || "HD Portrait";
        
        let profileTextArr = [];
        if (styleData.options) {
            styleData.options.forEach(optGroup => {
                const chosenVal = selectedOptions[optGroup.id];
                if (chosenVal) {
                    const choiceObj = optGroup.choices.find(c => (c.value || c.label) === chosenVal);
                    if (choiceObj && choiceObj.prompt) profileTextArr.push(choiceObj.prompt);
                }
            });
        }

        if (profileTextArr.length > 0) {
            const addedPrompt = profileTextArr.join(' ');
            if (finalPrompt.includes('{prompt}')) {
                finalPrompt = finalPrompt.replace('{prompt}', addedPrompt);
            } else if (finalPrompt.includes('{profile_text}')) {
                finalPrompt = finalPrompt.replace('{profile_text}', addedPrompt);
            } else {
                finalPrompt += ' ' + addedPrompt;
            }
        } else {
            finalPrompt = finalPrompt.replace('{prompt}', '').replace('{profile_text}', '');
        }

        // Upload foto asli apa adanya (tanpa kompresi) untuk referensi YorAI & QR Foto Asli
        updateProgress(26, "Menyimpan foto asli ke server...");
        const resOri = await fetch(API_URLS.upload, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: pbCapturedBase64 })
        });
        const dataOri = await resOri.json();
        if (!dataOri.success || !dataOri.url) {
            throw new Error("Gagal upload foto asli ke server.");
        }
        const originalHostedUrl = dataOri.url.startsWith('http') ? dataOri.url : getImageUrl(dataOri.url);

        const baseUrl = (appSettings.apiBaseUrl || 'https://yorai.id/api/v1').replace(/\/+$/, '');
        const useYorAI = baseUrl.includes('yorai.id') || appSettings.apiKey.startsWith('yor_');

        if (useYorAI) {
            const yorResult = await generateWithYorAI(
                baseUrl,
                appSettings.apiKey,
                appSettings.aiModel,
                finalPrompt.trim(),
                originalHostedUrl,
                updateProgress
            );

            if (yorResult.hostedUrl) {
                updateProgress(100, "Siap ditampilkan!");
                showResultScreen(yorResult.hostedUrl, pbCapturedBase64, originalHostedUrl);
                return;
            }

            updateProgress(92, "Menyimpan hasil AI ke server...");
            await finalizePhotoAndUpload(yorResult.finalImage, pbCapturedBase64, originalHostedUrl, yorResult.isUrl);
            updateProgress(100, "Siap ditampilkan!");
            return;
        }

        // Fallback jika suatu saat kembali ke endpoint kompatibel OpenAI
        updateProgress(50, "Menerapkan gaya fotomu via AI...");
        const formData = new FormData();
        formData.append("image", dataURItoBlob(pbCapturedBase64), "image.png");
        formData.append("prompt", finalPrompt.trim());
        formData.append("model", appSettings.aiModel || "gpt-image-2.5-sunburst");
        formData.append("n", "1");

        const response = await fetch(`${baseUrl}/images/edits`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${appSettings.apiKey}` },
            body: formData
        });
        
        const data = await response.json();
        if (data.error) throw new Error(data.error.message);

        let finalImage = "";
        let isUrl = false;
        if (data.data && data.data[0]) {
            if (data.data[0].b64_json) {
                finalImage = `data:image/jpeg;base64,${data.data[0].b64_json}`;
            } else if (data.data[0].url) {
                finalImage = data.data[0].url;
                isUrl = true;
            }
        }

        if (!finalImage) throw new Error("Format respons AI salah atau kosong.");

        updateProgress(92, "Menyimpan hasil AI ke server...");
        await finalizePhotoAndUpload(finalImage, pbCapturedBase64, originalHostedUrl, isUrl);
        updateProgress(100, "Siap ditampilkan!");
    } catch (error) {
        console.error("Error processAI:", error);
        alert(`Gagal memproses AI: ${error.message}`);
        window.switchScreen('screen-capture'); 
    }
};

async function finalizePhotoAndUpload(aiImage, originalImageBase64, originalHostedUrl, isUrl = false) {
    try {
        const payloadAi = isUrl ? { image_url: aiImage } : { image: aiImage };
        const resAi = await fetch(API_URLS.upload, { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' }, 
            body: JSON.stringify(payloadAi) 
        });
        const dataAi = await resAi.json();

        if (dataAi.success && dataAi.url) {
            const aiHostedUrl = dataAi.url.startsWith('http') ? dataAi.url : getImageUrl(dataAi.url);
            showResultScreen(aiHostedUrl, originalImageBase64, originalHostedUrl);
        } else {
            throw new Error("Upload hasil AI ke hosting gagal.");
        }
    } catch (error) { 
        alert("Gagal menyimpan foto hasil AI ke jaringan."); 
        window.switchScreen('screen-capture'); 
    }
}

// ==========================================
// FITUR MODAL CETAK & CSS INJECTOR
// ==========================================
window.openPrintModal = () => {
    const finalImgUrl = document.getElementById('result-final-img').src;
    if(!finalImgUrl || finalImgUrl.includes('data:image/svg+xml')) {
        alert("Gambar hasil AI belum tersedia.");
        return;
    }
    document.getElementById('print-image').src = finalImgUrl;
    document.getElementById('print-modal').classList.remove('hidden');
};

window.closePrintModal = () => {
    document.getElementById('print-modal').classList.add('hidden');
};

window.executePrint = (widthInch, heightInch) => {
    const sizeStr = `${widthInch}in ${heightInch}in landscape`; 
    let style = document.getElementById('print-page-style');
    if (!style) {
        style = document.createElement('style');
        style.id = 'print-page-style';
        document.head.appendChild(style);
    }
    style.innerHTML = `@page { size: ${sizeStr}; margin: 0; }`;
    window.closePrintModal();
    setTimeout(() => { window.print(); }, 300);
};