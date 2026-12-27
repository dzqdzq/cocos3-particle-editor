(function (global) {
  const POSITION_FREE = 0;
  const POSITION_RELATIVE = 1;
  const POSITION_GROUPED = 2;

  const KEYS = [
    'angle', 'angleVariance',
    'blendFuncDestination', 'blendFuncSource',
    'duration', 'emissionRate', 'emitterType',
    'finishColorAlpha', 'finishColorBlue', 'finishColorGreen', 'finishColorRed',
    'finishColorVarianceAlpha', 'finishColorVarianceBlue', 'finishColorVarianceGreen', 'finishColorVarianceRed',
    'finishParticleSize', 'finishParticleSizeVariance',
    'gravityx', 'gravityy',
    'maxParticles',
    'maxRadius', 'maxRadiusVariance', 'minRadius', 'minRadiusVariance',
    'particleLifespan', 'particleLifespanVariance',
    'positionType',
    'radialAccelVariance', 'radialAcceleration',
    'rotatePerSecond', 'rotatePerSecondVariance',
    'rotationEnd', 'rotationEndVariance',
    'rotationIsDir',
    'rotationStart', 'rotationStartVariance',
    'sourcePositionVariancex', 'sourcePositionVariancey',
    'sourcePositionx', 'sourcePositiony',
    'speed', 'speedVariance',
    'startColorAlpha', 'startColorBlue', 'startColorGreen', 'startColorRed',
    'startColorVarianceAlpha', 'startColorVarianceBlue', 'startColorVarianceGreen', 'startColorVarianceRed',
    'startParticleSize', 'startParticleSizeVariance',
    'tangentialAccelVariance', 'tangentialAcceleration',
    'textureFileName', 'textureImageData',
  ];

  function defaultConfig() {
    return {
      angle: 90,
      angleVariance: 10,
      blendFuncDestination: 1,
      blendFuncSource: 770,
      duration: -1,
      emissionRate: 100,
      emitterType: 0,
      finishColorAlpha: 0,
      finishColorBlue: 0,
      finishColorGreen: 0,
      finishColorRed: 0,
      finishColorVarianceAlpha: 0,
      finishColorVarianceBlue: 0,
      finishColorVarianceGreen: 0,
      finishColorVarianceRed: 0,
      finishParticleSize: 8,
      finishParticleSizeVariance: 0,
      gravityx: 0,
      gravityy: 0,
      maxParticles: 200,
      maxRadius: 0,
      maxRadiusVariance: 0,
      minRadius: 0,
      minRadiusVariance: 0,
      particleLifespan: 2,
      particleLifespanVariance: 0.4,
      positionType: POSITION_FREE,
      radialAccelVariance: 0,
      radialAcceleration: 0,
      rotatePerSecond: 0,
      rotatePerSecondVariance: 0,
      rotationEnd: 0,
      rotationEndVariance: 0,
      rotationIsDir: false,
      rotationStart: 0,
      rotationStartVariance: 0,
      sourcePositionVariancex: 0,
      sourcePositionVariancey: 0,
      sourcePositionx: 0,
      sourcePositiony: 0,
      speed: 80,
      speedVariance: 20,
      startColorAlpha: 1,
      startColorBlue: 0.3,
      startColorGreen: 0.55,
      startColorRed: 1,
      startColorVarianceAlpha: 0,
      startColorVarianceBlue: 0.1,
      startColorVarianceGreen: 0.1,
      startColorVarianceRed: 0.1,
      startParticleSize: 32,
      startParticleSizeVariance: 8,
      tangentialAccelVariance: 0,
      tangentialAcceleration: 0,
      textureFileName: 'particle_texture.png',
      textureImageData: '',
    };
  }

  function toBool(value) {
    if (value === true || value === 1) return true;
    const text = String(value == null ? '' : value).toLowerCase();
    return text === 'true' || text === '1';
  }

  function autoEmissionRate(config) {
    const life = Math.max(0.0001, Number(config.particleLifespan) || 0);
    const total = Number(config.maxParticles) || 0;
    return Math.min(total / life, Number.MAX_VALUE);
  }

  function normalizeConfig(input, options) {
    const opts = options || {};
    const raw = input || {};
    const cfg = Object.assign(defaultConfig(), raw);
    cfg.emitterType = Number(cfg.emitterType) || 0;
    cfg.positionType = raw.positionType !== undefined ? Number(raw.positionType) : POSITION_FREE;
    if (![POSITION_FREE, POSITION_RELATIVE, POSITION_GROUPED].includes(cfg.positionType)) {
      cfg.positionType = POSITION_FREE;
    }
    cfg.rotationIsDir = toBool(raw.rotationIsDir !== undefined ? raw.rotationIsDir : cfg.rotationIsDir);
    cfg.blendFuncSource = Number(raw.blendFuncSource != null ? raw.blendFuncSource : 770);
    cfg.blendFuncDestination = Number(raw.blendFuncDestination != null ? raw.blendFuncDestination : 771);
    if (!raw.emissionRate) {
      cfg.emissionRate = autoEmissionRate(cfg);
    } else {
      cfg.emissionRate = Number(raw.emissionRate);
    }
    if (opts.keepSourcePosition) {
      cfg.sourcePositionx = Number(opts.sourcePositionx) || 0;
      cfg.sourcePositiony = Number(opts.sourcePositiony) || 0;
    }
    return cfg;
  }

  function parsePlist(xmlStr) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlStr, 'text/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('Plist 解析失败');
    }
    const dict = doc.querySelector('plist > dict');
    if (!dict) throw new Error('不是有效的粒子 Plist');

    const result = {};
    const children = Array.from(dict.children);
    for (let i = 0; i < children.length; i += 1) {
      const keyNode = children[i];
      if (keyNode.tagName !== 'key') continue;
      const valueNode = children[i + 1];
      if (!valueNode) continue;
      const key = keyNode.textContent;
      const tag = valueNode.tagName;
      if (tag === 'real' || tag === 'integer') {
        result[key] = Number(valueNode.textContent);
      } else if (tag === 'true') {
        result[key] = true;
      } else if (tag === 'false') {
        result[key] = false;
      } else {
        result[key] = valueNode.textContent.replace(/\s+/g, '');
      }
      i += 1;
    }
    return normalizeConfig(result);
  }

  function xmlEscape(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function numberTag(value) {
    const num = Number(value);
    if (Number.isInteger(num) && Math.abs(num) < 1e9 && String(value).indexOf('.') === -1) {
      return `<integer>${num}</integer>`;
    }
    return `<real>${num}</real>`;
  }

  function toPlist(config, options) {
    const opts = options || {};
    const includeTexture = opts.includeTexture !== false;
    const cfg = normalizeConfig(config);
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
    ];

    KEYS.forEach((key) => {
      if (key === 'textureImageData' && !includeTexture) return;
      if (key === 'textureFileName') {
        lines.push(`\t<key>${key}</key>`);
        lines.push(`\t<string>${xmlEscape(cfg[key] || 'particle_texture.png')}</string>`);
        return;
      }
      if (key === 'textureImageData') {
        lines.push(`\t<key>${key}</key>`);
        lines.push(`\t<string>${cfg[key] || ''}</string>`);
        return;
      }
      if (key === 'rotationIsDir') {
        lines.push(`\t<key>${key}</key>`);
        lines.push(cfg.rotationIsDir ? '\t<true/>' : '\t<false/>');
        return;
      }
      if (
        key === 'blendFuncDestination' || key === 'blendFuncSource'
        || key === 'emitterType' || key === 'positionType' || key === 'maxParticles'
      ) {
        lines.push(`\t<key>${key}</key>`);
        lines.push(`\t<integer>${Math.round(Number(cfg[key]) || 0)}</integer>`);
        return;
      }
      lines.push(`\t<key>${key}</key>`);
      lines.push(`\t${numberTag(cfg[key])}`);
    });

    lines.push('</dict>');
    lines.push('</plist>');
    lines.push('');
    return lines.join('\n');
  }

  function uint8ToBase64(u8) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToUint8(b64) {
    const binary = atob(String(b64 || '').replace(/\s+/g, ''));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }

  async function gzipBytes(u8) {
    if (typeof CompressionStream === 'undefined') return u8;
    const stream = new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function gunzipBytes(u8) {
    if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
      const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    return u8;
  }

  async function encodeTextureImageData(dataUrl) {
    const base64 = String(dataUrl).split(',')[1] || '';
    const pngBytes = base64ToUint8(base64);
    const gz = await gzipBytes(pngBytes);
    return uint8ToBase64(gz);
  }

  async function decodeTextureImageData(textureImageData) {
    if (!textureImageData) return null;
    const bytes = base64ToUint8(textureImageData);
    const raw = await gunzipBytes(bytes);
    return `data:image/png;base64,${uint8ToBase64(raw)}`;
  }

  global.PlistIO = {
    KEYS,
    POSITION_FREE,
    POSITION_RELATIVE,
    POSITION_GROUPED,
    defaultConfig,
    normalizeConfig,
    autoEmissionRate,
    parsePlist,
    toPlist,
    encodeTextureImageData,
    decodeTextureImageData,
    uint8ToBase64,
    base64ToUint8,
  };
})(window);
