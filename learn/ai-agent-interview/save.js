// SPDX-License-Identifier: GPL-3.0-only
import {
  hasSavedCourse, MESSAGE, offlineStatusFromMessage, waitForWorkerActivation,
} from '/learn/offline-core.mjs';

const courseId = 'ai-agent-interview';
const manifestUrl = new URL('./offline-manifest.json', import.meta.url).href;
const button = document.querySelector('#save');
const status = document.querySelector('#save-status');

function display(state, text) {
  status.dataset.state = state;
  status.textContent = text;
  button.disabled = state === 'progress';
  if (state === 'ready') button.textContent = '检查离线版更新';
  if (state === 'error') button.textContent = '重新保存';
}

if ('serviceWorker' in navigator && 'caches' in window) {
  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    if (data?.courseId !== courseId) return;
    const update = offlineStatusFromMessage(data);
    if (update) display(update.state, update.text);
  });

  button.addEventListener('click', async () => {
    display('progress', '正在准备离线内容…');
    try {
      let registration = await navigator.serviceWorker.getRegistration('/learn/');
      if (navigator.onLine || !registration?.active) {
        registration = await navigator.serviceWorker.register('/learn/sw.js', {
          scope: '/learn/', type: 'module', updateViaCache: 'none',
        });
        await waitForWorkerActivation(registration);
      }
      const ready = await navigator.serviceWorker.ready;
      ready.active.postMessage({ type: MESSAGE.cacheCourse, courseId, manifestUrl });
    } catch {
      display('error', '保存失败。请联网重试，或下载 ZIP。');
    }
  });

  try {
    if (await hasSavedCourse(caches, courseId, manifestUrl)) {
      display('ready', '已可离线阅读');
    }
    button.hidden = false;
  } catch {
    status.textContent = '浏览器缓存不可用，可下载 ZIP 后离线阅读。';
  }
}
