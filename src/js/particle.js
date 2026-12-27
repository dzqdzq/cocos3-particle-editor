(function (global) {
  const MODE_GRAVITY = 0;
  const MODE_RADIUS = 1;
  const POSITION_FREE = 0;
  const POSITION_RELATIVE = 1;
  const POSITION_GROUPED = 2;
  const START_SIZE_EQUAL_TO_END_SIZE = -1;
  const START_RADIUS_EQUAL_TO_END_RADIUS = -1;
  const MAX_PARTICLE_DELTA_TIME = 0.0667;

  function rand11() {
    return (Math.random() - 0.5) * 2;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function ParticleEmitter(gl, config) {
    this.gl = gl;
    this.config = PlistIO.normalizeConfig(config || {});
    this.particles = [];
    this.elapsed = 0;
    this.emitCounter = 0;
    this.active = true;
    this.visible = true;
    this.texture = null;
    this.textureImage = null;
    this.aspectRatio = 1;
    this._initBuffers();
  }

  ParticleEmitter.prototype._initBuffers = function () {
    this.vbo = this.gl.createBuffer();
  };

  ParticleEmitter.prototype.setTextureFromImage = function (image) {
    const gl = this.gl;
    if (this.texture) gl.deleteTexture(this.texture);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    this.texture = tex;
    this.textureImage = image;
    this.aspectRatio = image && image.height ? image.width / image.height : 1;
  };

  ParticleEmitter.prototype.applyConfig = function (partial, reset) {
    const keepX = this.config.sourcePositionx;
    const keepY = this.config.sourcePositiony;
    this.config = PlistIO.normalizeConfig(Object.assign({}, this.config, partial || {}));
    if (partial && partial.sourcePositionx == null) this.config.sourcePositionx = keepX;
    if (partial && partial.sourcePositiony == null) this.config.sourcePositiony = keepY;
    if (reset) this.reset();
  };

  ParticleEmitter.prototype.reset = function () {
    this.particles = [];
    this.elapsed = 0;
    this.emitCounter = 0;
    this.active = true;
  };

  ParticleEmitter.prototype.setPosition = function (x, y) {
    this.config.sourcePositionx = x;
    this.config.sourcePositiony = y;
  };

  ParticleEmitter.prototype._initParticle = function () {
    const c = this.config;
    const p = {};
    p.timeToLive = Math.max(0, c.particleLifespan + c.particleLifespanVariance * rand11());
    const timeToLive = Math.max(0.0001, p.timeToLive);

    p.x = c.sourcePositionVariancex * rand11();
    p.y = c.sourcePositionVariancey * rand11();
    p.startX = c.sourcePositionx;
    p.startY = c.sourcePositiony;

    const sr = clamp(c.startColorRed + c.startColorVarianceRed * rand11(), 0, 1);
    const sg = clamp(c.startColorGreen + c.startColorVarianceGreen * rand11(), 0, 1);
    const sb = clamp(c.startColorBlue + c.startColorVarianceBlue * rand11(), 0, 1);
    const sa = clamp(c.startColorAlpha + c.startColorVarianceAlpha * rand11(), 0, 1);
    p.colorR = sr;
    p.colorG = sg;
    p.colorB = sb;
    p.colorA = sa;
    p.deltaR = (clamp(c.finishColorRed + c.finishColorVarianceRed * rand11(), 0, 1) - sr) / timeToLive;
    p.deltaG = (clamp(c.finishColorGreen + c.finishColorVarianceGreen * rand11(), 0, 1) - sg) / timeToLive;
    p.deltaB = (clamp(c.finishColorBlue + c.finishColorVarianceBlue * rand11(), 0, 1) - sb) / timeToLive;
    p.deltaA = (clamp(c.finishColorAlpha + c.finishColorVarianceAlpha * rand11(), 0, 1) - sa) / timeToLive;

    p.size = Math.max(0, c.startParticleSize + c.startParticleSizeVariance * rand11());
    if (c.finishParticleSize === START_SIZE_EQUAL_TO_END_SIZE) {
      p.deltaSize = 0;
    } else {
      const endSize = Math.max(0, c.finishParticleSize + c.finishParticleSizeVariance * rand11());
      p.deltaSize = (endSize - p.size) / timeToLive;
    }

    p.rotation = c.rotationStart + c.rotationStartVariance * rand11();
    const endSpin = c.rotationEnd + c.rotationEndVariance * rand11();
    p.deltaRotation = (endSpin - p.rotation) / timeToLive;
    p.aspectRatio = this.aspectRatio || 1;

    const angle = (c.angle + c.angleVariance * rand11()) * Math.PI / 180;
    if (c.emitterType === MODE_RADIUS) {
      const startRadius = c.maxRadius + c.maxRadiusVariance * rand11();
      const endRadius = c.minRadius + c.minRadiusVariance * rand11();
      p.radius = startRadius;
      p.deltaRadius = c.minRadius === START_RADIUS_EQUAL_TO_END_RADIUS
        ? 0
        : (endRadius - startRadius) / timeToLive;
      p.angle = angle;
      p.degreesPerSecond = (c.rotatePerSecond + c.rotatePerSecondVariance * rand11()) * Math.PI / 180;
    } else {
      const speed = c.speed + c.speedVariance * rand11();
      p.dirX = Math.cos(angle) * speed;
      p.dirY = Math.sin(angle) * speed;
      p.radialAccel = c.radialAcceleration + c.radialAccelVariance * rand11();
      p.tangentialAccel = c.tangentialAcceleration + c.tangentialAccelVariance * rand11();
      if (c.rotationIsDir) {
        p.rotation = -Math.atan2(p.dirY, p.dirX) * 180 / Math.PI;
      }
    }
    return p;
  };

  ParticleEmitter.prototype.update = function (dt) {
    if (!this.visible) return;
    const c = this.config;
    dt = Math.min(dt, MAX_PARTICLE_DELTA_TIME);

    if (this.active && c.emissionRate) {
      const rate = 1 / c.emissionRate;
      if (this.particles.length < c.maxParticles) this.emitCounter += dt;
      while (this.particles.length < c.maxParticles && this.emitCounter > rate) {
        this.particles.push(this._initParticle());
        this.emitCounter -= rate;
      }
      this.elapsed += dt;
      if (c.duration !== -1 && c.duration < this.elapsed) {
        this.active = false;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.timeToLive -= dt;
      if (p.timeToLive <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      if (c.emitterType === MODE_RADIUS) {
        p.angle += p.degreesPerSecond * dt;
        p.radius += p.deltaRadius * dt;
        p.x = -Math.cos(p.angle) * p.radius;
        p.y = -Math.sin(p.angle) * p.radius;
      } else {
        let radialX = 0;
        let radialY = 0;
        if (p.x || p.y) {
          const len = Math.sqrt(p.x * p.x + p.y * p.y);
          radialX = p.x / len;
          radialY = p.y / len;
        }
        let tangentialX = radialX;
        let tangentialY = radialY;
        radialX *= p.radialAccel;
        radialY *= p.radialAccel;
        const newY = tangentialX;
        tangentialX = -tangentialY;
        tangentialY = newY;
        tangentialX *= p.tangentialAccel;
        tangentialY *= p.tangentialAccel;

        p.dirX += (radialX + tangentialX + c.gravityx) * dt;
        p.dirY += (radialY + tangentialY + c.gravityy) * dt;
        p.x += p.dirX * dt;
        p.y += p.dirY * dt;
      }

      p.colorR += p.deltaR * dt;
      p.colorG += p.deltaG * dt;
      p.colorB += p.deltaB * dt;
      p.colorA += p.deltaA * dt;
      p.size = Math.max(0, p.size + p.deltaSize * dt);
      p.rotation += p.deltaRotation * dt;
    }
  };

  ParticleEmitter.prototype._drawPos = function (p) {
    const c = this.config;
    if (c.positionType === POSITION_GROUPED) {
      return { x: p.x + c.sourcePositionx, y: p.y + c.sourcePositiony };
    }
    return { x: p.x + p.startX, y: p.y + p.startY };
  };

  ParticleEmitter.prototype.draw = function (program, canvasHeight) {
    if (!this.visible || !this.texture || this.particles.length === 0) return;
    const gl = this.gl;
    const verts = new Float32Array(this.particles.length * 6 * 8);

    let offset = 0;
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      const draw = this._drawPos(p);
      let width = p.size;
      let height = width;
      const aspectRatio = p.aspectRatio || 1;
      if (aspectRatio > 1) height = width / aspectRatio;
      else width = height * aspectRatio;
      const halfW = width * 0.5;
      const halfH = height * 0.5;
      const rad = -p.rotation * Math.PI / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const y = canvasHeight - draw.y;

      const corners = [
        [-halfW, -halfH, 0, 1],
        [halfW, -halfH, 1, 1],
        [-halfW, halfH, 0, 0],
        [halfW, -halfH, 1, 1],
        [halfW, halfH, 1, 0],
        [-halfW, halfH, 0, 0],
      ];

      for (let k = 0; k < 6; k += 1) {
        const lx = corners[k][0];
        const ly = corners[k][1];
        const rx = lx * cos - ly * sin;
        const ry = lx * sin + ly * cos;
        verts[offset++] = draw.x + rx;
        verts[offset++] = y + ry;
        verts[offset++] = corners[k][2];
        verts[offset++] = corners[k][3];
        verts[offset++] = clamp(p.colorR, 0, 1);
        verts[offset++] = clamp(p.colorG, 0, 1);
        verts[offset++] = clamp(p.colorB, 0, 1);
        verts[offset++] = clamp(p.colorA, 0, 1);
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);

    const stride = 8 * 4;
    const locPos = gl.getAttribLocation(program, 'a_position');
    const locUv = gl.getAttribLocation(program, 'a_uv');
    const locColor = gl.getAttribLocation(program, 'a_color');
    gl.enableVertexAttribArray(locPos);
    gl.enableVertexAttribArray(locUv);
    gl.enableVertexAttribArray(locColor);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, stride, 8);
    gl.vertexAttribPointer(locColor, 4, gl.FLOAT, false, stride, 16);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.blendFunc(this._glBlend(this.config.blendFuncSource), this._glBlend(this.config.blendFuncDestination));
    gl.drawArrays(gl.TRIANGLES, 0, this.particles.length * 6);
  };

  ParticleEmitter.prototype._glBlend = function (value) {
    const gl = this.gl;
    const map = {
      0: gl.ZERO,
      1: gl.ONE,
      768: gl.SRC_COLOR,
      769: gl.ONE_MINUS_SRC_COLOR,
      770: gl.SRC_ALPHA,
      771: gl.ONE_MINUS_SRC_ALPHA,
      772: gl.DST_ALPHA,
      773: gl.ONE_MINUS_DST_ALPHA,
      774: gl.DST_COLOR,
      775: gl.ONE_MINUS_DST_COLOR,
      776: gl.SRC_ALPHA_SATURATE,
    };
    return map[value] != null ? map[value] : gl.ONE;
  };

  ParticleEmitter.prototype.destroy = function () {
    const gl = this.gl;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.vbo) gl.deleteBuffer(this.vbo);
  };

  function createProgram(gl) {
    const vs = `
      attribute vec2 a_position;
      attribute vec2 a_uv;
      attribute vec4 a_color;
      uniform vec2 u_resolution;
      varying vec2 v_uv;
      varying vec4 v_color;
      void main() {
        vec2 zeroToOne = a_position / u_resolution;
        vec2 clip = zeroToOne * 2.0 - 1.0;
        gl_Position = vec4(clip * vec2(1.0, -1.0), 0.0, 1.0);
        v_uv = a_uv;
        v_color = a_color;
      }
    `;
    const fs = `
      precision mediump float;
      varying vec2 v_uv;
      varying vec4 v_color;
      uniform sampler2D u_texture;
      void main() {
        vec4 tex = texture2D(u_texture, v_uv);
        gl_FragColor = tex * v_color;
      }
    `;
    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
      }
      return shader;
    }
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    return program;
  }

  function ParticleWorld(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', { premultipliedAlpha: false, alpha: true })
      || canvas.getContext('experimental-webgl');
    if (!this.gl) throw new Error('当前环境不支持 WebGL');
    this.program = createProgram(this.gl);
    this.emitters = [];
    this.bgColor = [0, 0, 0, 1];
    this.bgImage = null;
    this.bgTexture = null;
    this.quadBuffer = this.gl.createBuffer();
    this.lastTime = performance.now();
  }

  ParticleWorld.prototype.resize = function (designWidth, designHeight, scale, dpr) {
    const ratio = dpr || window.devicePixelRatio || 1;
    const viewScale = scale || 1;
    this.designWidth = designWidth;
    this.designHeight = designHeight;
    this.scale = viewScale;
    this.viewWidth = Math.max(1, Math.round(designWidth * viewScale));
    this.viewHeight = Math.max(1, Math.round(designHeight * viewScale));
    this.canvas.width = Math.max(1, Math.floor(designWidth * ratio));
    this.canvas.height = Math.max(1, Math.floor(designHeight * ratio));
    this.canvas.style.width = `${this.viewWidth}px`;
    this.canvas.style.height = `${this.viewHeight}px`;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  };

  ParticleWorld.prototype.setBackgroundColor = function (r, g, b, a) {
    this.bgColor = [r, g, b, a == null ? 1 : a];
  };

  ParticleWorld.prototype.setBackgroundImage = function (image) {
    const gl = this.gl;
    if (this.bgTexture) gl.deleteTexture(this.bgTexture);
    this.bgImage = image;
    if (!image) {
      this.bgTexture = null;
      return;
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    this.bgTexture = tex;
  };

  ParticleWorld.prototype.addEmitter = function (config) {
    const emitter = new ParticleEmitter(this.gl, config);
    this.emitters.push(emitter);
    return emitter;
  };

  ParticleWorld.prototype.removeEmitter = function (index) {
    const emitter = this.emitters[index];
    if (!emitter) return;
    emitter.destroy();
    this.emitters.splice(index, 1);
  };

  ParticleWorld.prototype._drawTexturedQuad = function (texture, x, y, w, h) {
    const gl = this.gl;
    const verts = new Float32Array([
      x, y, 0, 0, 1, 1, 1, 1,
      x + w, y, 1, 0, 1, 1, 1, 1,
      x, y + h, 0, 1, 1, 1, 1, 1,
      x + w, y, 1, 0, 1, 1, 1, 1,
      x + w, y + h, 1, 1, 1, 1, 1, 1,
      x, y + h, 0, 1, 1, 1, 1, 1,
    ]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
    const stride = 32;
    const locPos = gl.getAttribLocation(this.program, 'a_position');
    const locUv = gl.getAttribLocation(this.program, 'a_uv');
    const locColor = gl.getAttribLocation(this.program, 'a_color');
    gl.enableVertexAttribArray(locPos);
    gl.enableVertexAttribArray(locUv);
    gl.enableVertexAttribArray(locColor);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, stride, 8);
    gl.vertexAttribPointer(locColor, 4, gl.FLOAT, false, stride, 16);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };

  ParticleWorld.prototype.render = function () {
    const now = performance.now();
    const dt = Math.min(MAX_PARTICLE_DELTA_TIME, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const gl = this.gl;
    const w = this.designWidth;
    const h = this.designHeight;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(this.bgColor[0], this.bgColor[1], this.bgColor[2], this.bgColor[3]);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    gl.useProgram(this.program);
    gl.uniform2f(gl.getUniformLocation(this.program, 'u_resolution'), w, h);
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_texture'), 0);

    if (this.bgTexture) {
      this._drawTexturedQuad(this.bgTexture, 0, 0, w, h);
    }

    this.emitters.forEach((emitter) => {
      emitter.update(dt);
      emitter.draw(this.program, h);
    });
  };

  global.ParticleEngine = {
    MODE_GRAVITY,
    MODE_RADIUS,
    POSITION_FREE,
    POSITION_RELATIVE,
    POSITION_GROUPED,
    ParticleEmitter,
    ParticleWorld,
  };
})(window);
