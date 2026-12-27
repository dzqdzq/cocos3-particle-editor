(function () {
  const TEXTURE_DIR = './assets/textures/';
  const BLEND_OPTIONS = [
    [0, 'GL_ZERO'], [1, 'GL_ONE'], [768, 'GL_SRC_COLOR'], [769, 'GL_ONE_MINUS_SRC_COLOR'],
    [770, 'GL_SRC_ALPHA'], [771, 'GL_ONE_MINUS_SRC_ALPHA'], [772, 'GL_DST_ALPHA'],
    [773, 'GL_ONE_MINUS_DST_ALPHA'], [774, 'GL_DST_COLOR'], [775, 'GL_ONE_MINUS_DST_COLOR'],
    [776, 'GL_SRC_ALPHA_SATURATE'],
  ];

  const state = {
    world: null,
    emitters: [],
    selected: 0,
    currentFile: null,
    designWidth: 750,
    designHeight: 1334,
    scale: 0.5,
    snapshots: [],
    dragging: false,
    padDrag: null,
  };

  const els = {};

  function $(id) { return document.getElementById(id); }

  function setStatus(text) {
    els.status.textContent = text;
  }

  function selectedEmitter() {
    return state.emitters[state.selected];
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function canvasPoint(event) {
    const rect = els.preview.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * state.designWidth;
    const yFromTop = (event.clientY - rect.top) / rect.height * state.designHeight;
    return { x, y: state.designHeight - yFromTop };
  }

  function applyCanvasSize() {
    const w = Math.round(state.designWidth * state.scale);
    const h = Math.round(state.designHeight * state.scale);
    state.world.resize(state.designWidth, state.designHeight, state.scale, window.devicePixelRatio || 1);
    els.overlay.width = w;
    els.overlay.height = h;
    els.overlay.style.width = `${w}px`;
    els.overlay.style.height = `${h}px`;
    els.canvasLabel.textContent = `${state.designWidth}x${state.designHeight}`;
  }

  function drawOverlay() {
    const ctx = els.overlay.getContext('2d');
    const w = els.overlay.width;
    const h = els.overlay.height;
    ctx.clearRect(0, 0, w, h);
    if ($('toggle-grid').checked) {
      const gap = Number($('grid-size').value) * state.scale;
      ctx.strokeStyle = 'rgba(160,160,160,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = gap; x < w; x += gap) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = gap; y < h; y += gap) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();
    }

    const emitter = selectedEmitter();
    if (!emitter) return;
    const c = emitter.config;
    const sx = c.sourcePositionx * state.scale;
    const sy = (state.designHeight - c.sourcePositiony) * state.scale;
    ctx.strokeStyle = 'rgba(255,90,90,0.9)';
    ctx.lineWidth = 1;
    if (c.emitterType === 0) {
      const rw = c.sourcePositionVariancex * 2 * state.scale;
      const rh = c.sourcePositionVariancey * 2 * state.scale;
      ctx.strokeRect(sx - rw / 2, sy - rh / 2, rw, rh);
    } else {
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(4, (c.maxRadius + c.maxRadiusVariance) * state.scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(2, c.minRadius * state.scale), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(sx - 8, sy);
    ctx.lineTo(sx + 8, sy);
    ctx.moveTo(sx, sy - 8);
    ctx.lineTo(sx, sy + 8);
    ctx.stroke();
  }

  function emissionRateOf(config) {
    return Number(config.emissionRate) || PlistIO.autoEmissionRate(config);
  }

  function makePropRow(def) {
    const row = document.createElement('div');
    row.className = 'prop-row';
    row.innerHTML = `
      <div class="name">${def.label}</div>
      <div class="value" data-value></div>
      <div class="prop-controls"></div>
    `;
    const controls = row.querySelector('.prop-controls');
    def.fields.forEach((field) => {
      const range = document.createElement('input');
      range.type = 'range';
      range.min = field.min;
      range.max = field.max;
      range.step = field.step || 1;
      range.dataset.key = field.key;
      const number = document.createElement('input');
      number.type = 'number';
      number.step = field.step || 1;
      number.dataset.key = field.key;
      controls.appendChild(range);
      controls.appendChild(number);
    });
    return row;
  }

  function bindPropRows(container, defs) {
    container.innerHTML = '';
    defs.forEach((def) => container.appendChild(makePropRow(def)));
    container.querySelectorAll('input').forEach((input) => {
      input.addEventListener('input', () => {
        const emitter = selectedEmitter();
        if (!emitter) return;
        const key = input.dataset.key;
        const value = Number(input.value);
        emitter.config[key] = value;
        if (key === 'maxParticles' || key === 'particleLifespan' || key === 'emissionRate') {
          emitter.reset();
        }
        syncUI();
      });
    });
  }

  const SHAPE_START = [
    { label: 'StartSize', fields: [{ key: 'startParticleSize', min: 0, max: 400 }, { key: 'startParticleSizeVariance', min: 0, max: 400 }] },
    { label: 'StartSpin', fields: [{ key: 'rotationStart', min: -1440, max: 1440 }, { key: 'rotationStartVariance', min: 0, max: 1440 }] },
    { label: 'StartA', fields: [{ key: 'startColorAlpha', min: 0, max: 1, step: 0.01 }, { key: 'startColorVarianceAlpha', min: 0, max: 1, step: 0.01 }] },
    { label: 'StartR', fields: [{ key: 'startColorRed', min: 0, max: 1, step: 0.01 }, { key: 'startColorVarianceRed', min: 0, max: 1, step: 0.01 }] },
    { label: 'StartG', fields: [{ key: 'startColorGreen', min: 0, max: 1, step: 0.01 }, { key: 'startColorVarianceGreen', min: 0, max: 1, step: 0.01 }] },
    { label: 'StartB', fields: [{ key: 'startColorBlue', min: 0, max: 1, step: 0.01 }, { key: 'startColorVarianceBlue', min: 0, max: 1, step: 0.01 }] },
  ];
  const SHAPE_END = [
    { label: 'EndSize', fields: [{ key: 'finishParticleSize', min: -1, max: 400 }, { key: 'finishParticleSizeVariance', min: 0, max: 400 }] },
    { label: 'EndSpin', fields: [{ key: 'rotationEnd', min: -1440, max: 1440 }, { key: 'rotationEndVariance', min: 0, max: 1440 }] },
    { label: 'EndA', fields: [{ key: 'finishColorAlpha', min: 0, max: 1, step: 0.01 }, { key: 'finishColorVarianceAlpha', min: 0, max: 1, step: 0.01 }] },
    { label: 'EndR', fields: [{ key: 'finishColorRed', min: 0, max: 1, step: 0.01 }, { key: 'finishColorVarianceRed', min: 0, max: 1, step: 0.01 }] },
    { label: 'EndG', fields: [{ key: 'finishColorGreen', min: 0, max: 1, step: 0.01 }, { key: 'finishColorVarianceGreen', min: 0, max: 1, step: 0.01 }] },
    { label: 'EndB', fields: [{ key: 'finishColorBlue', min: 0, max: 1, step: 0.01 }, { key: 'finishColorVarianceBlue', min: 0, max: 1, step: 0.01 }] },
  ];
  const MOTION_COMMON = [
    { label: 'TotalParticle', fields: [{ key: 'maxParticles', min: 1, max: 2000, step: 1 }] },
    { label: 'Duration', fields: [{ key: 'duration', min: -1, max: 10, step: 0.05 }] },
    { label: 'Life', fields: [{ key: 'particleLifespan', min: 0.05, max: 10, step: 0.05 }, { key: 'particleLifespanVariance', min: 0, max: 10, step: 0.05 }] },
    { label: 'EmissionRate', fields: [{ key: 'emissionRate', min: 0, max: 800, step: 1 }] },
    { label: 'Angle', fields: [{ key: 'angle', min: -180, max: 180, step: 1 }, { key: 'angleVariance', min: 0, max: 180, step: 1 }] },
    { label: 'PosVar', fields: [{ key: 'sourcePositionVariancex', min: 0, max: 800 }, { key: 'sourcePositionVariancey', min: 0, max: 800 }] },
  ];
  const MOTION_GRAVITY = [
    { label: 'Speed', fields: [{ key: 'speed', min: 0, max: 600 }, { key: 'speedVariance', min: 0, max: 600 }] },
    { label: 'Gravity', fields: [{ key: 'gravityx', min: -1200, max: 1200 }, { key: 'gravityy', min: -1200, max: 1200 }] },
    { label: 'RadialAccel', fields: [{ key: 'radialAcceleration', min: -800, max: 800 }, { key: 'radialAccelVariance', min: 0, max: 600 }] },
    { label: 'TangentialAccel', fields: [{ key: 'tangentialAcceleration', min: -800, max: 800 }, { key: 'tangentialAccelVariance', min: 0, max: 600 }] },
  ];
  const MOTION_RADIUS = [
    { label: 'StartRadius', fields: [{ key: 'maxRadius', min: 0, max: 1000 }, { key: 'maxRadiusVariance', min: 0, max: 1000 }] },
    { label: 'EndRadius', fields: [{ key: 'minRadius', min: -1, max: 1000 }, { key: 'minRadiusVariance', min: 0, max: 1000 }] },
    { label: 'RotatePerS', fields: [{ key: 'rotatePerSecond', min: -1000, max: 1000 }, { key: 'rotatePerSecondVariance', min: 0, max: 1000 }] },
  ];

  function fillBlendSelects() {
    ['blend-src', 'blend-dst'].forEach((id) => {
      const select = $(id);
      select.innerHTML = BLEND_OPTIONS.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
    });
  }

  function renderTemplates() {
    const groups = {};
    ParticleTemplates.templates.forEach((item) => {
      groups[item.group] = groups[item.group] || [];
      groups[item.group].push(item);
    });
    els.templateList.innerHTML = Object.keys(groups).map((group) => {
      const buttons = groups[group].map((item) => `<button data-template="${item.id}">${item.name}</button>`).join('');
      return `<div class="template-group"><strong>${group}</strong>${buttons}</div>`;
    }).join('');
    els.templateList.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => applyTemplate(btn.dataset.template));
    });
  }

  function renderTextures() {
    els.textures.innerHTML = ParticleTemplates.textures.map((name) => (
      `<button data-tex="${name}" title="${name}"><img src="${TEXTURE_DIR}${name}.png" alt="${name}"></button>`
    )).join('');
    els.textures.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => applyBuiltinTexture(btn.dataset.tex));
    });
  }

  function renderSlots() {
    const html = state.emitters.map((emitter, index) => {
      const active = index === state.selected ? 'active' : '';
      const off = emitter.visible ? '' : 'off';
      return `<button class="${active} ${off}" data-slot="${index}">Emit${index + 1}</button>
              <button data-toggle="${index}">${emitter.visible ? '隐藏' : '显示'}</button>`;
    }).join('');
    els.slots.innerHTML = `${html}<button id="btn-add-emitter">添加发射器</button>
      <button id="btn-dup-emitter">复制</button>
      <button id="btn-del-emitter">删除</button>`;
    els.slots.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selected = Number(btn.dataset.slot);
        selectedEmitter().visible = true;
        syncUI();
      });
    });
    els.slots.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const emitter = state.emitters[Number(btn.dataset.toggle)];
        emitter.visible = !emitter.visible;
        syncUI();
      });
    });
    $('btn-add-emitter').onclick = addEmitter;
    $('btn-dup-emitter').onclick = duplicateEmitter;
    $('btn-del-emitter').onclick = deleteEmitter;
  }

  async function applyBuiltinTexture(name) {
    const emitter = selectedEmitter();
    if (!emitter) return;
    const img = await loadImage(`${TEXTURE_DIR}${name}.png`);
    emitter.setTextureFromImage(img);
    emitter.textureName = name;
    emitter.textureDataUrl = canvasFromImage(img);
    emitter.config.textureFileName = `${name}.png`;
    $('texture-filename').value = emitter.config.textureFileName;
    els.currentTex.src = emitter.textureDataUrl;
    els.textures.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tex === name);
    });
    await refreshPlistText();
  }

  function canvasFromImage(img) {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  }

  async function applyTemplate(id) {
    const item = ParticleTemplates.templates.find((t) => t.id === id);
    if (!item) return;
    const emitter = selectedEmitter();
    const posx = emitter ? emitter.config.sourcePositionx : state.designWidth / 2;
    const posy = emitter ? emitter.config.sourcePositiony : state.designHeight / 2;
    const config = Object.assign({}, item.config, {
      sourcePositionx: posx,
      sourcePositiony: posy,
    });
    if (!emitter) {
      await createEmitter(config, item.texture);
    } else {
      emitter.applyConfig(config, true);
      await applyBuiltinTexture(item.texture);
    }
    syncUI();
    setStatus(`已应用模板：${item.name}`);
  }

  async function createEmitter(config, textureName) {
    const emitter = state.world.addEmitter(config);
    emitter.textureName = textureName || '_s_fire';
    state.emitters.push(emitter);
    state.selected = state.emitters.length - 1;
    await applyBuiltinTexture(emitter.textureName);
    return emitter;
  }

  async function addEmitter() {
    const config = PlistIO.defaultConfig();
    config.sourcePositionx = state.designWidth / 2 + state.emitters.length * 20;
    config.sourcePositiony = state.designHeight / 2;
    await createEmitter(config, '_s_fire');
    syncUI();
  }

  async function duplicateEmitter() {
    const src = selectedEmitter();
    if (!src) return;
    const config = Object.assign({}, src.config, {
      sourcePositionx: src.config.sourcePositionx + 40,
      sourcePositiony: src.config.sourcePositiony + 40,
    });
    const emitter = await createEmitter(config, src.textureName);
    if (src.textureDataUrl) {
      const img = await loadImage(src.textureDataUrl);
      emitter.setTextureFromImage(img);
      emitter.textureDataUrl = src.textureDataUrl;
    }
    syncUI();
  }

  function deleteEmitter() {
    if (state.emitters.length <= 1) return;
    state.world.removeEmitter(state.selected);
    state.emitters.splice(state.selected, 1);
    state.selected = Math.max(0, state.selected - 1);
    syncUI();
  }

  function syncPropContainer(container) {
    const emitter = selectedEmitter();
    if (!emitter) return;
    container.querySelectorAll('.prop-row').forEach((row) => {
      const inputs = row.querySelectorAll('input');
      const values = [];
      inputs.forEach((input) => {
        const key = input.dataset.key;
        const value = key === 'emissionRate' ? emissionRateOf(emitter.config) : emitter.config[key];
        if (typeof value === 'boolean') {
          if (document.activeElement !== input) input.value = value ? 1 : 0;
          if (input.type === 'range') values.push(value ? 1 : 0);
          return;
        }
        if (document.activeElement !== input) input.value = value;
        if (input.type === 'range') values.push(Number(value));
      });
      const label = row.querySelector('[data-value]');
      if (values.length === 1) label.textContent = formatNum(values[0]);
      else label.textContent = `${formatNum(values[0])} ± ${formatNum(values[1] || 0)}`;
    });
  }

  function formatNum(v) {
    const n = Number(v);
    return Math.abs(n) >= 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n * 100) / 100);
  }

  function rgba(r, g, b, a) {
    return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
  }

  async function refreshPlistText() {
    const emitter = selectedEmitter();
    if (!emitter) return;
    const config = Object.assign({}, emitter.config);
    config.textureFileName = $('texture-filename').value || config.textureFileName;
    if ($('embed-texture').checked && emitter.textureDataUrl) {
      config.textureImageData = await PlistIO.encodeTextureImageData(emitter.textureDataUrl);
    } else {
      config.textureImageData = '';
    }
    els.plistText.value = PlistIO.toPlist(config, { includeTexture: $('embed-texture').checked });
  }

  function drawPads() {
    const emitter = selectedEmitter();
    if (!emitter) return;
    const c = emitter.config;
    drawAnglePad(c);
    drawAreaPad(c);
    drawGravPad(c);
  }

  function drawAnglePad(c) {
    const canvas = $('pad-angle');
    const ctx = canvas.getContext('2d');
    const s = canvas.width;
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = '#555';
    ctx.beginPath();
    ctx.moveTo(s / 2, 0); ctx.lineTo(s / 2, s);
    ctx.moveTo(0, s / 2); ctx.lineTo(s, s / 2);
    ctx.stroke();
    const rad = c.angle * Math.PI / 180;
    const len = Math.min(s / 2 - 8, c.speed / 4);
    ctx.strokeStyle = '#ff5858';
    ctx.beginPath();
    ctx.moveTo(s / 2, s / 2);
    ctx.lineTo(s / 2 + Math.cos(rad) * len, s / 2 - Math.sin(rad) * len);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, 28, -(c.angle + c.angleVariance) * Math.PI / 180, -(c.angle - c.angleVariance) * Math.PI / 180, true);
    ctx.stroke();
    $('pad-angle-label').textContent = `${Math.round(c.angle)}° / ${Math.round(c.speed)}`;
  }

  function drawAreaPad(c) {
    const canvas = $('pad-area');
    const ctx = canvas.getContext('2d');
    const s = canvas.width;
    ctx.clearRect(0, 0, s, s);
    const rw = Math.min(s - 8, c.sourcePositionVariancex / 2);
    const rh = Math.min(s - 8, c.sourcePositionVariancey / 2);
    ctx.strokeStyle = '#ff5858';
    ctx.strokeRect(s / 2 - rw, s / 2 - rh, rw * 2, rh * 2);
    $('pad-area-label').textContent = `${Math.round(c.sourcePositionVariancex * 2)} x ${Math.round(c.sourcePositionVariancey * 2)}`;
  }

  function drawGravPad(c) {
    const canvas = $('pad-grav');
    const ctx = canvas.getContext('2d');
    const s = canvas.width;
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = '#555';
    ctx.beginPath();
    ctx.moveTo(s / 2, 0); ctx.lineTo(s / 2, s);
    ctx.moveTo(0, s / 2); ctx.lineTo(s, s / 2);
    ctx.stroke();
    ctx.strokeStyle = '#ff5858';
    ctx.beginPath();
    ctx.moveTo(s / 2, s / 2);
    ctx.lineTo(s / 2 + c.gravityx / 16, s / 2 - c.gravityy / 16);
    ctx.stroke();
    $('pad-grav-label').textContent = `${Math.round(c.gravityx)} ${Math.round(c.gravityy)}`;
  }

  function bindPad(canvas, type) {
    const handler = (event) => {
      const emitter = selectedEmitter();
      if (!emitter) return;
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width * canvas.width - canvas.width / 2;
      const y = (event.clientY - rect.top) / rect.height * canvas.height - canvas.height / 2;
      if (type === 'angle') {
        emitter.config.angle = Math.round(Math.atan2(-y, x) * 180 / Math.PI);
        emitter.config.speed = Math.round(Math.sqrt(x * x + y * y) * 4);
      } else if (type === 'area') {
        emitter.config.sourcePositionVariancex = Math.round(Math.abs(x) * 2);
        emitter.config.sourcePositionVariancey = Math.round(Math.abs(y) * 2);
      } else {
        emitter.config.gravityx = Math.round(x * 16);
        emitter.config.gravityy = Math.round(-y * 16);
      }
      syncUI();
    };
    canvas.addEventListener('mousedown', (event) => {
      state.padDrag = type;
      handler(event);
    });
    window.addEventListener('mousemove', (event) => {
      if (state.padDrag === type) handler(event);
    });
    window.addEventListener('mouseup', () => {
      if (state.padDrag === type) state.padDrag = null;
    });
  }

  function syncUI() {
    const emitter = selectedEmitter();
    renderSlots();
    if (!emitter) return;
    const c = emitter.config;
    els.emitterPos.textContent = `${Math.round(c.sourcePositionx)} ${Math.round(c.sourcePositiony)}`;
    els.particleCount.textContent = String(emitter.particles.length);
    els.emitterActive.textContent = String(emitter.active);
    els.emitterActive.style.color = emitter.active ? '#fff' : '#ff6b6b';
    $('start-color-preview').style.background = rgba(c.startColorRed, c.startColorGreen, c.startColorBlue, c.startColorAlpha);
    $('end-color-preview').style.background = rgba(c.finishColorRed, c.finishColorGreen, c.finishColorBlue, c.finishColorAlpha);
    $('blend-src').value = String(c.blendFuncSource);
    $('blend-dst').value = String(c.blendFuncDestination);
    $('mode-gravity').classList.toggle('active', c.emitterType === 0);
    $('mode-radius').classList.toggle('active', c.emitterType === 1);
    $('pane-gravity').classList.toggle('hidden', c.emitterType !== 0);
    $('pane-radius').classList.toggle('hidden', c.emitterType !== 1);
    $('position-type').value = String(c.positionType || 0);
    $('rotation-is-dir').checked = !!c.rotationIsDir;
    $('rotation-is-dir-wrap').classList.toggle('hidden', c.emitterType !== 0);
    if (emitter.textureDataUrl) els.currentTex.src = emitter.textureDataUrl;
    syncPropContainer($('shape-start'));
    syncPropContainer($('shape-end'));
    syncPropContainer($('motion-common'));
    syncPropContainer($('motion-gravity'));
    syncPropContainer($('motion-radius'));
    drawPads();
    refreshPlistText();
  }

  async function openPlist() {
    if (!window.editorAPI) return;
    const result = await window.editorAPI.openPlist();
    if (!result) return;
    try {
      const config = PlistIO.parsePlist(result.content);
      const emitter = selectedEmitter();
      config.sourcePositionx = emitter.config.sourcePositionx;
      config.sourcePositiony = emitter.config.sourcePositiony;
      emitter.applyConfig(config, true);
      if (config.textureImageData) {
        const dataUrl = await PlistIO.decodeTextureImageData(config.textureImageData);
        if (dataUrl) {
          const img = await loadImage(dataUrl);
          emitter.setTextureFromImage(img);
          emitter.textureDataUrl = dataUrl;
        }
      }
      state.currentFile = result.filePath;
      $('texture-filename').value = config.textureFileName || 'particle_texture.png';
      syncUI();
      setStatus(`已打开 ${result.filePath}`);
    } catch (err) {
      setStatus(err.message);
    }
  }

  async function savePlist(saveAs) {
    const emitter = selectedEmitter();
    if (!emitter || !window.editorAPI) return;
    await refreshPlistText();
    const defaultPath = (!saveAs && state.currentFile) ? state.currentFile : 'particle.plist';
    if (!saveAs && state.currentFile) {
      const result = await window.editorAPI.savePlist({
        defaultPath: state.currentFile,
        content: els.plistText.value,
      });
      if (result) {
        state.currentFile = result.filePath;
        setStatus(`已保存 ${result.filePath}`);
      }
      return;
    }
    const result = await window.editorAPI.savePlist({
      defaultPath,
      content: els.plistText.value,
    });
    if (result) {
      state.currentFile = result.filePath;
      setStatus(`已保存 ${result.filePath}`);
    }
  }

  async function exportPng() {
    const emitter = selectedEmitter();
    if (!emitter || !emitter.textureDataUrl || !window.editorAPI) return;
    const result = await window.editorAPI.savePng({
      defaultPath: $('texture-filename').value || 'particle_texture.png',
      dataUrl: emitter.textureDataUrl,
    });
    if (result) setStatus(`已导出 ${result.filePath}`);
  }

  function bindEvents() {
    document.querySelectorAll('.tabs button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tabs button').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        $(`tab-${btn.dataset.tab}`).classList.add('active');
        if (btn.dataset.tab === 'export') refreshPlistText();
      });
    });

    document.querySelectorAll('.scale-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.scale-btns button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.scale = Number(btn.dataset.scale);
        applyCanvasSize();
      });
    });

    $('resolution').addEventListener('change', () => {
      const [w, h] = $('resolution').value.split('x').map(Number);
      state.designWidth = w;
      state.designHeight = h;
      applyCanvasSize();
    });

    $('bg-color').addEventListener('input', () => {
      const hex = $('bg-color').value;
      const r = parseInt(hex.slice(1, 3), 16) / 255;
      const g = parseInt(hex.slice(3, 5), 16) / 255;
      const b = parseInt(hex.slice(5, 7), 16) / 255;
      state.world.setBackgroundColor(r, g, b, 1);
    });

    $('btn-bg-image').onclick = async () => {
      if (!window.editorAPI) return;
      const result = await window.editorAPI.openBackground();
      if (!result) return;
      const img = await loadImage(result.dataUrl);
      state.world.setBackgroundImage(img);
    };
    $('btn-bg-clear').onclick = () => state.world.setBackgroundImage(null);
    $('btn-reset').onclick = () => state.emitters.forEach((e) => e.reset());
    $('btn-snapshot').onclick = async () => {
      await refreshPlistText();
      state.snapshots.push(els.plistText.value);
      renderSnapshots();
    };
    $('btn-open').onclick = openPlist;
    $('btn-save').onclick = () => savePlist(false);
    $('btn-save-as').onclick = () => savePlist(true);
    $('btn-export-png').onclick = exportPng;
    $('btn-upload-tex').onclick = async () => {
      if (!window.editorAPI) return;
      const result = await window.editorAPI.openTexture();
      if (!result) return;
      const emitter = selectedEmitter();
      const img = await loadImage(result.dataUrl);
      emitter.setTextureFromImage(img);
      emitter.textureDataUrl = canvasFromImage(img);
      emitter.textureName = result.fileName;
      emitter.config.textureFileName = result.fileName;
      $('texture-filename').value = result.fileName;
      syncUI();
    };
    $('btn-apply-plist').onclick = async () => {
      try {
        const config = PlistIO.parsePlist(els.plistText.value);
        const emitter = selectedEmitter();
        config.sourcePositionx = emitter.config.sourcePositionx;
        config.sourcePositiony = emitter.config.sourcePositiony;
        emitter.applyConfig(config, true);
        if (config.textureImageData) {
          const dataUrl = await PlistIO.decodeTextureImageData(config.textureImageData);
          if (dataUrl) {
            const img = await loadImage(dataUrl);
            selectedEmitter().setTextureFromImage(img);
            selectedEmitter().textureDataUrl = dataUrl;
          }
        }
        syncUI();
        setStatus('已从文本应用 Plist');
      } catch (err) {
        setStatus(err.message);
      }
    };
    $('btn-copy-plist').onclick = async () => {
      await refreshPlistText();
      await navigator.clipboard.writeText(els.plistText.value);
      setStatus('Plist 已复制');
    };
    $('embed-texture').onchange = refreshPlistText;
    $('texture-filename').onchange = refreshPlistText;
    $('blend-src').onchange = () => {
      selectedEmitter().config.blendFuncSource = Number($('blend-src').value);
      syncUI();
    };
    $('blend-dst').onchange = () => {
      selectedEmitter().config.blendFuncDestination = Number($('blend-dst').value);
      syncUI();
    };
    document.querySelectorAll('[data-blend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const emitter = selectedEmitter();
        const map = {
          add: [770, 1],
          normal: [770, 771],
          soft: [770, 1],
          linear: [1, 1],
          screen: [775, 1],
          multiply: [774, 771],
        };
        const pair = map[btn.dataset.blend];
        emitter.config.blendFuncSource = pair[0];
        emitter.config.blendFuncDestination = pair[1];
        syncUI();
      });
    });
    $('mode-gravity').onclick = () => {
      selectedEmitter().config.emitterType = 0;
      syncUI();
    };
    $('mode-radius').onclick = () => {
      selectedEmitter().config.emitterType = 1;
      if (!selectedEmitter().config.maxRadius) selectedEmitter().config.maxRadius = 80;
      syncUI();
    };
    $('position-type').onchange = () => {
      selectedEmitter().config.positionType = Number($('position-type').value);
      selectedEmitter().reset();
      syncUI();
    };
    $('rotation-is-dir').onchange = () => {
      selectedEmitter().config.rotationIsDir = $('rotation-is-dir').checked;
      selectedEmitter().reset();
      syncUI();
    };

    els.preview.addEventListener('mousedown', (event) => {
      state.dragging = true;
      moveEmitter(event);
    });
    window.addEventListener('mousemove', (event) => {
      if (state.dragging) moveEmitter(event);
    });
    window.addEventListener('mouseup', () => { state.dragging = false; });

    window.addEventListener('keydown', (event) => {
      if (!event.altKey) return;
      const emitter = selectedEmitter();
      if (!emitter) return;
      if (event.key === 'c' || event.key === 'C') document.querySelector('[data-tab="shape"]').click();
      if (event.key === 'm' || event.key === 'M') document.querySelector('[data-tab="motion"]').click();
      if (event.key === 't' || event.key === 'T') document.querySelector('[data-tab="template"]').click();
      if (event.key === 'a' || event.key === 'A') addEmitter();
      if (event.key === 'd' || event.key === 'D') duplicateEmitter();
      if (event.key === 'g' || event.key === 'G') { emitter.config.emitterType = 0; syncUI(); }
      if (event.key === 'r' || event.key === 'R') { emitter.config.emitterType = 1; syncUI(); }
      if (event.key === 'ArrowLeft') { emitter.config.angle += 10; syncUI(); }
      if (event.key === 'ArrowRight') { emitter.config.angle -= 10; syncUI(); }
    });

    if (window.editorAPI) {
      window.editorAPI.onMenu('menu:open', openPlist);
      window.editorAPI.onMenu('menu:save', () => savePlist(false));
      window.editorAPI.onMenu('menu:saveAs', () => savePlist(true));
      window.editorAPI.onMenu('menu:exportPng', exportPng);
    }
  }

  function moveEmitter(event) {
    const emitter = selectedEmitter();
    if (!emitter) return;
    const p = canvasPoint(event);
    emitter.setPosition(p.x, p.y);
    if (!emitter.active) emitter.reset();
    els.emitterPos.textContent = `${Math.round(p.x)} ${Math.round(p.y)}`;
  }

  function renderSnapshots() {
    els.snapshots.innerHTML = state.snapshots.map((_, i) => `<button data-snap="${i}">s${i}</button>`).join('')
      + (state.snapshots.length ? '<button id="btn-clear-snap">清空</button>' : '');
    els.snapshots.querySelectorAll('[data-snap]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const xml = state.snapshots[Number(btn.dataset.snap)];
        const config = PlistIO.parsePlist(xml);
        const emitter = selectedEmitter();
        config.sourcePositionx = emitter.config.sourcePositionx;
        config.sourcePositiony = emitter.config.sourcePositiony;
        emitter.applyConfig(config, true);
        if (config.textureImageData) {
          const dataUrl = await PlistIO.decodeTextureImageData(config.textureImageData);
          if (dataUrl) {
            const img = await loadImage(dataUrl);
            selectedEmitter().setTextureFromImage(img);
            selectedEmitter().textureDataUrl = dataUrl;
          }
        }
        syncUI();
      });
    });
    const clearBtn = $('btn-clear-snap');
    if (clearBtn) {
      clearBtn.onclick = () => {
        state.snapshots = [];
        renderSnapshots();
      };
    }
  }

  function loopFiniteEmitters() {
    state.emitters.forEach((emitter) => {
      const c = emitter.config;
      if (c.duration === -1) return;
      if (!emitter.active && emitter.particles.length === 0) {
        emitter.reset();
      }
    });
  }

  function tick() {
    state.world.render();
    loopFiniteEmitters();
    drawOverlay();
    const emitter = selectedEmitter();
    if (emitter) {
      els.particleCount.textContent = String(emitter.particles.length);
      els.emitterActive.textContent = String(emitter.active);
    }
    requestAnimationFrame(tick);
  }

  async function init() {
    [
      'status', 'preview', 'overlay', 'canvas-label', 'emitter-pos', 'particle-count',
      'emitter-active', 'slots', 'template-list', 'textures', 'current-tex', 'plist-text', 'snapshots',
    ].forEach((id) => {
      const camel = id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      els[camel] = $(id);
    });
    els.preview = $('preview');
    els.overlay = $('overlay');
    els.status = $('status');
    els.canvasLabel = $('canvas-label');
    els.emitterPos = $('emitter-pos');
    els.particleCount = $('particle-count');
    els.emitterActive = $('emitter-active');
    els.slots = $('slots');
    els.templateList = $('template-list');
    els.textures = $('textures');
    els.currentTex = $('current-tex');
    els.plistText = $('plist-text');
    els.snapshots = $('snapshots');

    state.world = new ParticleEngine.ParticleWorld(els.preview);
    applyCanvasSize();
    fillBlendSelects();
    bindPropRows($('shape-start'), SHAPE_START);
    bindPropRows($('shape-end'), SHAPE_END);
    bindPropRows($('motion-common'), MOTION_COMMON);
    bindPropRows($('motion-gravity'), MOTION_GRAVITY);
    bindPropRows($('motion-radius'), MOTION_RADIUS);
    renderTemplates();
    renderTextures();
    bindPad($('pad-angle'), 'angle');
    bindPad($('pad-area'), 'area');
    bindPad($('pad-grav'), 'grav');
    bindEvents();

    const meteor = ParticleTemplates.templates[0];
    const config = Object.assign({}, meteor.config, {
      sourcePositionx: state.designWidth / 2,
      sourcePositiony: state.designHeight / 2,
    });
    await createEmitter(config, meteor.texture);
    syncUI();
    tick();
    setStatus('编辑器已启动');
  }

  window.addEventListener('DOMContentLoaded', init);
})();
