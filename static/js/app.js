'use strict';

// ── Generic page behaviour ──────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function () {
    var toast = document.getElementById('appToast');
    if (toast) new bootstrap.Toast(toast, { delay: toast.classList.contains('text-bg-danger') ? 7000 : 3500 }).show();

    // Drop ?msg / ?error from the address bar so a refresh does not re-show the toast.
    if (/[?&](msg|error)=/.test(location.search)) {
        var url = new URL(location.href);
        url.searchParams.delete('msg');
        url.searchParams.delete('error');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
    }

    document.querySelectorAll('input[name="phone"], input[type="tel"]').forEach(function (input) {
        input.addEventListener('input', function () {
            var v = this.value.replace(/\D/g, '').substring(0, 11);
            this.value = v.length > 4 ? v.substring(0, 4) + '-' + v.substring(4) : v;
        });
    });

    document.addEventListener('submit', function (e) {
        if (e.defaultPrevented) return;
        var form = e.target;
        var btn = e.submitter;
        var message = (btn && btn.dataset.confirm) || form.dataset.confirm;
        if (message && !confirm(message)) { e.preventDefault(); return; }
        if (btn && !btn.dataset.noSpinner) {
            var label = btn.innerHTML;
            // Disable after the browser has captured the form data.
            setTimeout(function () {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Please wait…';
            }, 0);
            setTimeout(function () { btn.disabled = false; btn.innerHTML = label; }, 15000);
        }
    });

    document.querySelectorAll('[data-list-filter]').forEach(initListFilter);
    document.querySelectorAll('[data-pdf-target]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var name = btn.dataset.pdfName.replace(/[^\w\-]+/g, '_') + '.pdf';
            downloadPDF(btn, btn.dataset.pdfTarget, name);
        });
    });
    document.querySelectorAll('.print-timestamp').forEach(function (el) { el.textContent = formatNow(); });

    if (document.querySelector('[data-scan-form]')) {
        initScannerInput();
        initCameraScan();
    }
});

// ── Barcode scanning ────────────────────────────────────────────────────────
function openScan(code) {
    location.href = '/scan?q=' + encodeURIComponent(code.trim());
}

// A USB barcode scanner "types" the code far faster than a person, then
// presses Enter. Catch that anywhere on the page so staff can scan without
// clicking the scan box first; if the code landed in a text field, remove it.
function initScannerInput() {
    var buffer = '', lastKey = 0;
    document.addEventListener('keydown', function (e) {
        var target = e.target;
        if (target.closest && target.closest('[data-scan-form]')) return;
        var now = Date.now();
        if (now - lastKey > 40) buffer = '';
        lastKey = now;
        if (e.key === 'Enter') {
            if (buffer.length >= 4) {
                e.preventDefault();
                e.stopImmediatePropagation();
                if (typeof target.value === 'string' && target.value.slice(-buffer.length) === buffer) {
                    target.value = target.value.slice(0, -buffer.length);
                }
                openScan(buffer);
            }
            buffer = '';
        } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
            buffer += e.key;
        }
    }, true);
}

// Phones: scan with the camera where the browser can read barcodes (Chrome on Android).
function initCameraScan() {
    var buttons = document.querySelectorAll('[data-scan-camera]');
    var modalEl = document.getElementById('cameraScanModal');
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !modalEl) return;

    var modal = new bootstrap.Modal(modalEl);
    var video = modalEl.querySelector('video');
    var status = modalEl.querySelector('[data-camera-status]');
    var detector = new BarcodeDetector();
    var stream = null, timer = null;

    function stop() {
        clearTimeout(timer);
        if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
        stream = null;
    }

    function detect() {
        detector.detect(video).then(function (codes) {
            if (codes.length) { stop(); modal.hide(); openScan(codes[0].rawValue); return; }
            timer = setTimeout(detect, 250);
        }).catch(function () { timer = setTimeout(detect, 500); });
    }

    buttons.forEach(function (btn) {
        btn.hidden = false;
        btn.addEventListener('click', function () {
            status.textContent = 'Starting camera…';
            modal.show();
            navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(function (s) {
                stream = s;
                video.srcObject = s;
                return video.play();
            }).then(function () {
                status.textContent = 'Hold the barcode inside the box.';
                detect();
            }).catch(function () {
                status.textContent = 'Could not open the camera. Please allow camera access, or type the Lab No. instead.';
            });
        });
    });
    modalEl.addEventListener('hidden.bs.modal', stop);
}

function formatNow() {
    var d = new Date();
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' +
        d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

// ── Client-side list filtering (orders, reports, patients) ──────────────────
// Rows carry data-search (lower-case text) and optionally data-status / data-date.
function initListFilter(root) {
    var rows = Array.prototype.slice.call(root.querySelectorAll('[data-row]'));
    var search = root.querySelector('[data-filter-search]');
    var date = root.querySelector('[data-filter-date]');
    var statusButtons = root.querySelectorAll('[data-filter-status]');
    var clear = root.querySelector('[data-filter-clear]');
    var empty = root.querySelector('[data-filter-empty]');
    var status = '';

    function apply() {
        var term = search ? search.value.toLowerCase().trim() : '';
        var day = date ? date.value : '';
        var visible = 0;
        rows.forEach(function (r) {
            var show = (!term || r.dataset.search.indexOf(term) !== -1) &&
                (!status || r.dataset.status === status) &&
                (!day || r.dataset.date === day);
            r.classList.toggle('d-none', !show);
            if (show) visible++;
        });
        if (empty) empty.classList.toggle('d-none', visible > 0 || rows.length === 0);
        if (clear) clear.classList.toggle('d-none', !term && !day && !status);
    }

    var query = new URLSearchParams(location.search).get('q');
    if (search && query) search.value = query;
    if (search) search.addEventListener('input', apply);
    if (date) date.addEventListener('change', apply);
    statusButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
            status = btn.dataset.filterStatus;
            statusButtons.forEach(function (b) { b.classList.toggle('active', b === btn); });
            apply();
        });
    });
    if (clear) clear.addEventListener('click', function () {
        if (search) search.value = '';
        if (date) date.value = '';
        status = '';
        statusButtons.forEach(function (b) { b.classList.toggle('active', b.dataset.filterStatus === ''); });
        apply();
        if (search) search.focus();
    });
    apply();
}

// ── Result entry ────────────────────────────────────────────────────────────
// Mirrors result_flag() in helpers.py.
function resultFlag(value, range) {
    var v = String(value || '').trim();
    if (!/^-?\d+(\.\d+)?$/.test(v)) return '';
    var n = parseFloat(v), ref = String(range || '').trim(), m;
    if ((m = ref.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/))) {
        return n < parseFloat(m[1]) ? 'L' : n > parseFloat(m[2]) ? 'H' : '';
    }
    if ((m = ref.match(/^<\s*(\d+(?:\.\d+)?)$/))) return n >= parseFloat(m[1]) ? 'H' : '';
    if ((m = ref.match(/^>\s*(\d+(?:\.\d+)?)$/))) return n <= parseFloat(m[1]) ? 'L' : '';
    return '';
}

function initResultsForm(form) {
    var results = Array.prototype.slice.call(form.querySelectorAll('.result-input'));
    var fields = Array.prototype.slice.call(form.querySelectorAll('.result-input, .notes-input'));
    var progressText = form.querySelector('[data-progress-text]');
    var progressBar = form.querySelector('[data-progress-bar]');
    var finalButton = form.querySelector('[data-final-action]');
    var submitting = false;

    function hasUnsavedChanges() {
        return fields.some(function (f) { return f.value !== f.defaultValue; });
    }

    function refreshRow(input) {
        var row = input.closest('tr');
        var flag = resultFlag(input.value, input.dataset.range);
        var badge = row.querySelector('.result-flag');
        badge.textContent = flag === 'H' ? 'High' : flag === 'L' ? 'Low' : '';
        badge.className = 'result-flag' + (flag ? ' flag-' + flag : '');
        input.classList.toggle('is-abnormal', !!flag);
        row.classList.toggle('row-done', input.value.trim() !== '');
    }

    function refreshProgress() {
        var done = results.filter(function (i) { return i.value.trim() !== ''; }).length;
        if (progressText) progressText.textContent = done + ' of ' + results.length + ' entered';
        if (progressBar) progressBar.style.width = (results.length ? (done / results.length) * 100 : 0) + '%';
        return results.length - done;
    }

    function focusField(field) {
        field.focus();
        field.select();
        field.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function nextResultAfter(field) {
        var row = field.closest('tr');
        for (var i = 0; i < results.length; i++) {
            if (results[i].compareDocumentPosition(row) & Node.DOCUMENT_POSITION_PRECEDING) return results[i];
        }
        return null;
    }

    results.forEach(function (input) {
        refreshRow(input);
        input.addEventListener('input', function () { refreshRow(input); refreshProgress(); });
    });
    refreshProgress();

    form.addEventListener('keydown', function (e) {
        var field = e.target;
        if (fields.indexOf(field) === -1) return;
        var idx = results.indexOf(field);

        if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) {
                var prev = idx > 0 ? results[idx - 1] : (idx === -1 ? field.closest('tr').querySelector('.result-input') : null);
                if (prev) focusField(prev);
                return;
            }
            var next = idx !== -1 ? results[idx + 1] : nextResultAfter(field);
            if (next) focusField(next);
            else if (finalButton) finalButton.focus();
        } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && idx !== -1) {
            var target = results[idx + (e.key === 'ArrowDown' ? 1 : -1)];
            if (target) { e.preventDefault(); focusField(target); }
        }
    });

    form.addEventListener('submit', function (e) {
        var btn = e.submitter;
        if (btn && btn.dataset.completeAction) {
            var missing = refreshProgress();
            var msg = missing > 0
                ? missing + (missing === 1 ? ' test has' : ' tests have') + ' no result yet.\n\nComplete the order and create the report anyway?'
                : 'All results entered. Complete the order and create the report?';
            if (!confirm(msg)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        }
        submitting = true;
    });

    window.addEventListener('beforeunload', function (e) {
        if (!submitting && hasUnsavedChanges()) { e.preventDefault(); e.returnValue = ''; }
    });

    var firstEmpty = results.filter(function (i) { return !i.value.trim(); })[0];
    if (firstEmpty) firstEmpty.focus({ preventScroll: true });
}

// ── PDF download ────────────────────────────────────────────────────────────
function downloadPDF(btn, elementId, fileName) {
    var element = document.getElementById(elementId);
    if (!element) return;
    var label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Preparing…';
    element.querySelectorAll('.print-timestamp').forEach(function (el) { el.textContent = formatNow(); });

    // Places where a new page may start (top of a table row, section or the
    // footer), measured as a fraction of the sheet width, so pages never cut
    // through a line of text. The letterhead + patient details (.doc-top) are
    // repeated at the top of every page.
    var breaks = [], headerEnd = 0;
    function collectBreaks(doc) {
        var root = doc.getElementById(elementId);
        var top = root.getBoundingClientRect().top;
        var head = root.querySelector('.doc-top');
        if (head) headerEnd = (head.getBoundingClientRect().bottom - top) / root.offsetWidth;
        root.querySelectorAll('tbody tr, .rs, .rs-legend, .inv-total, .doc-foot').forEach(function (el) {
            var prev = el.previousElementSibling;
            if (el.tagName === 'TR' && (!prev || prev.classList.contains('rs-group'))) return;
            breaks.push((el.getBoundingClientRect().top - top) / root.offsetWidth);
        });
    }

    // Render at desktop width so a PDF made on a phone gets the same A4 layout.
    // The sheet is drawn edge to edge: it already has its own page margins.
    html2canvas(element, {
        scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false, windowWidth: 1200, onclone: collectBreaks,
    })
        .then(function (canvas) {
            var pdf = new jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
            var pageW = pdf.internal.pageSize.getWidth(), pageH = pdf.internal.pageSize.getHeight();
            var margin = 12;
            var pxPerMm = canvas.width / pageW;
            var cuts = breaks.map(function (f) { return Math.round(f * canvas.width); });
            var headerH = Math.round(headerEnd * canvas.width);
            var header = null;
            if (headerH > 0) {
                header = document.createElement('canvas');
                header.width = canvas.width;
                header.height = headerH;
                header.getContext('2d').drawImage(canvas, 0, 0);
            }
            var y = 0;
            for (var page = 0; y < canvas.height - pxPerMm; page++) {
                var top = page === 0 ? 0 : header ? headerH / pxPerMm + 4 : margin;
                var h = canvas.height - y;
                if (h > (pageH - top + 1) * pxPerMm) {
                    var room = Math.floor((pageH - top - margin) * pxPerMm);
                    var best = cuts.filter(function (c) { return c > y + room * 0.5 && c <= y + room; }).pop();
                    h = (best || y + room) - y;
                }
                var slice = document.createElement('canvas');
                slice.width = canvas.width;
                slice.height = h;
                var ctx = slice.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, slice.width, h);
                ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
                if (page > 0) {
                    pdf.addPage();
                    if (header) pdf.addImage(header.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, pageW, headerH / pxPerMm);
                }
                pdf.addImage(slice.toDataURL('image/jpeg', 0.95), 'JPEG', 0, top, pageW, h / pxPerMm);
                y += h;
            }
            pdf.save(fileName);
        })
        .catch(function () { alert('Could not create the PDF. Please use the Print button instead.'); })
        .finally(function () { btn.disabled = false; btn.innerHTML = label; });
}
