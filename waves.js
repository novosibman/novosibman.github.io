(function () {
    const canvas = document.getElementById('webgl-canvas');
    if (!canvas) return;

    // Detect page language (ru vs en fallback)
    const pageLang = (document.documentElement.lang || navigator.language || 'en').toLowerCase();
    const isRu = pageLang.startsWith('ru');

    const labels = isRu
        ? {
              fpsPrefix: 'FPS',
              offStatus: 'ВЫКЛ',
              noise: 'Шум',
              noiseTitle: 'Включить или выключить шум Перлина',
              color: 'Цвет',
              colorTitle: 'Включить или выключить анимацию оттенка цвета',
              waves: 'Волны',
              wavesTitle: 'Полностью включить или выключить анимацию волн',
          }
        : {
              fpsPrefix: 'FPS',
              offStatus: 'OFF',
              noise: 'Noise',
              noiseTitle: 'Toggle Perlin noise distortion',
              color: 'Color',
              colorTitle: 'Toggle wave hue animation',
              waves: 'Waves',
              wavesTitle: 'Toggle full wave animation',
          };

    // Inject minimal styles for the HUD controls and fixed-width FPS badge
    const styleEl = document.createElement('style');
    styleEl.textContent = `
        #webgl-hud-bar {
            position: fixed;
            left: 12px;
            bottom: 12px;
            z-index: 9999;
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 11px;
            line-height: 1;
            user-select: none;
        }
        #webgl-fps-counter {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 82px;
            flex-shrink: 0;
            text-align: center;
            padding: 5px 8px;
            border-radius: 9999px;
            background: rgba(3, 7, 18, 0.84);
            border: 1px solid rgba(56, 189, 248, 0.35);
            color: #38bdf8;
            pointer-events: none;
            box-sizing: border-box;
        }
        .webgl-pill-btn {
            appearance: none;
            -webkit-appearance: none;
            cursor: pointer;
            padding: 5px 11px;
            border-radius: 9999px;
            font-family: inherit;
            font-size: 11px;
            font-weight: 600;
            line-height: 1;
            border: 1px solid rgba(56, 189, 248, 0.45);
            background: rgba(14, 165, 233, 0.28);
            color: #e0f2fe;
            transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease, opacity 0.2s ease;
        }
        .webgl-pill-btn:hover {
            border-color: rgba(56, 189, 248, 0.85);
            background: rgba(14, 165, 233, 0.42);
        }
        .webgl-pill-btn.is-off {
            background: rgba(3, 7, 18, 0.78);
            border-color: rgba(148, 163, 184, 0.28);
            color: #64748b;
        }
        .webgl-pill-btn.is-off:hover {
            border-color: rgba(148, 163, 184, 0.5);
            color: #94a3b8;
        }
        .webgl-pill-btn:disabled {
            opacity: 0.45;
            cursor: not-allowed;
        }
    `;
    document.head.appendChild(styleEl);

    // Create HUD container
    const hudBar = document.createElement('div');
    hudBar.id = 'webgl-hud-bar';

    const fpsEl = document.createElement('div');
    fpsEl.id = 'webgl-fps-counter';
    fpsEl.textContent = `${labels.fpsPrefix}: --`;
    hudBar.appendChild(fpsEl);

    function createPillButton(text, title, initialState, onToggle) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'webgl-pill-btn' + (initialState ? '' : ' is-off');
        btn.textContent = text;
        btn.title = title;
        btn.setAttribute('aria-pressed', String(initialState));
        btn.addEventListener('click', () => {
            const nextState = btn.getAttribute('aria-pressed') !== 'true';
            btn.setAttribute('aria-pressed', String(nextState));
            btn.classList.toggle('is-off', !nextState);
            onToggle(nextState);
        });
        hudBar.appendChild(btn);
        return btn;
    }

    // Use default powerPreference so Firefox doesn't force sluggish fallback/iGPU throttling
    const gl = canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'default',
    });

    if (!gl) {
        fpsEl.textContent = 'WebGL N/A';
        document.body.appendChild(hudBar);
        return;
    }

    const vertexShaderSource = `
        attribute vec2 a_position;
        void main() {
            gl_Position = vec4(a_position, 0.0, 1.0);
        }
    `;

    const fragmentShaderSource = `
        precision mediump float;
        uniform vec2 u_resolution;
        uniform float u_waveTime;
        uniform float u_colorTime;
        uniform float u_noiseMix;
        uniform float u_globalBreath;
        uniform float u_wavesActive;

        float hash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
        }

        vec2 grad(vec2 p) {
            float angle = hash(p) * 6.2831853;
            return vec2(cos(angle), sin(angle));
        }

        float perlinNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

            float a = dot(grad(i), f);
            float b = dot(grad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
            float c = dot(grad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
            float d = dot(grad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));

            return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
            float value = 0.0;
            float amp = 0.5;
            for (int i = 0; i < 3; i++) {
                value += amp * perlinNoise(p);
                p *= 2.03;
                amp *= 0.5;
            }
            return value;
        }

        vec3 hueRotate(vec3 col, float shift) {
            const vec3 k = vec3(0.57735, 0.57735, 0.57735);
            float cosAngle = cos(shift);
            return col * cosAngle +
                   cross(k, col) * sin(shift) +
                   k * dot(k, col) * (1.0 - cosAngle);
        }

        void main() {
            float minRes = min(u_resolution.x, u_resolution.y);
            vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / minRes;

            // Deep dark indigo-slate base background
            vec3 bgColor = vec3(0.012, 0.018, 0.05) + vec3(0.018, 0.008, 0.04) * (1.0 - length(uv * 0.45));
            vec3 finalColor = bgColor;

            // Anti-aliased cyber grid
            float gridScale = 3.5;
            vec2 gridUv = uv * gridScale - 0.5;
            vec2 gridDist = abs(fract(gridUv) - 0.5);
            float pixelSize = (2.0 * gridScale) / minRes;
            vec2 gridAA = smoothstep(vec2(0.0), vec2(pixelSize * 1.35), gridDist);
            float gridLine = min(gridAA.x, gridAA.y);
            finalColor += vec3(0.06, 0.09, 0.24) * (1.0 - gridLine) * 0.65;

            if (u_wavesActive > 0.5) {
                vec3 purpleColor = vec3(0.58, 0.12, 0.98);
                vec3 emeraldColor = vec3(0.02, 0.95, 0.62);
                vec3 highlightTone = vec3(0.65, 0.96, 1.0);
                vec3 wavesAccum = vec3(0.0);

                // Compute base fractal noise only when noise is enabled
                float baseNoise = 0.0;
                if (u_noiseMix > 0.001) {
                    baseNoise = fbm(vec2(uv.x * 1.45 + u_waveTime * 0.14, uv.y * 0.95 - u_waveTime * 0.08));
                }

                for (float i = 1.0; i <= 6.0; i++) {
                    float t = i / 6.0;
                    float speed = u_waveTime * (0.14 + i * 0.035);
                    float freq = 1.2 + i * 0.32;
                    float amp = 0.26 / (i * 0.42);
                    float yOffset = (i - 3.5) * 0.15;

                    float cleanWave = sin(uv.x * freq + speed + i * 1.1) * amp
                                    + cos(uv.x * (freq * 0.45) - speed * 0.65) * (amp * 0.55);

                    float wave = cleanWave;
                    if (u_noiseMix > 0.001) {
                        float layerWarp = sin(i * 2.1 + uv.x * 0.8) * 0.16;
                        float noisyOffset = (baseNoise + layerWarp * baseNoise) * (0.48 + i * 0.045);
                        wave = cleanWave + noisyOffset * u_noiseMix;
                    }

                    float dist = abs(uv.y - wave - yOffset);

                    // Light pulse & shimmer along the wave
                    float pulsePhase = uv.x * 1.35 - u_waveTime * (0.55 + i * 0.08) + i * 1.4;
                    float wavePulse = 0.72 + 0.38 * sin(pulsePhase);
                    float shimmer = 0.88 + 0.18 * cos(uv.x * 3.1 + u_waveTime * 0.9 - i * 0.7);

                    // Fast algebraic glow approximations instead of expensive pow()
                    float rawCore = 0.006 / (dist + 0.0035);
                    float coreGlow = rawCore * sqrt(rawCore) * 0.92;

                    float rawBloom = 0.022 / (dist + 0.018);
                    float softBloom = rawBloom * (0.85 + 0.18 * rawBloom);

                    float colorMix = clamp(t + 0.12 * sin(uv.x * 0.9 + u_colorTime * 0.35 + i), 0.0, 1.0);
                    vec3 waveColor = mix(purpleColor, emeraldColor, colorMix);

                    float lightIntensity = wavePulse * shimmer * u_globalBreath;
                    vec3 litCore = mix(waveColor, highlightTone, clamp((wavePulse - 0.85) * 1.4, 0.0, 0.45));

                    wavesAccum += litCore * coreGlow * 0.52 * lightIntensity;
                    wavesAccum += waveColor * softBloom * 0.28 * (0.85 + 0.25 * wavePulse) * u_globalBreath;
                }

                // Single hue rotation pass outside the loop to save GPU ALU cycles
                float hueAngle = sin(u_colorTime * 0.28 + uv.x * 0.35 + uv.y * 0.4) * 0.85 + u_colorTime * 0.12;
                finalColor += hueRotate(wavesAccum, hueAngle);
            }

            // Soft exponential tone mapping
            finalColor = 1.0 - exp(-finalColor * 1.18);

            gl_FragColor = vec4(finalColor, 1.0);
        }
    `;

    function createShader(glCtx, type, source) {
        const shader = glCtx.createShader(type);
        glCtx.shaderSource(shader, source);
        glCtx.compileShader(shader);
        if (!glCtx.getShaderParameter(shader, glCtx.COMPILE_STATUS)) {
            console.error('Shader compile error:', glCtx.getShaderInfoLog(shader));
            glCtx.deleteShader(shader);
            return null;
        }
        return shader;
    }

    const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);
    if (!vertexShader || !fragmentShader) return;

    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error('Program link error:', gl.getProgramInfoLog(program));
        return;
    }

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
    );

    gl.useProgram(program);
    const positionLocation = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    const resolutionLocation = gl.getUniformLocation(program, 'u_resolution');
    const waveTimeLocation = gl.getUniformLocation(program, 'u_waveTime');
    const colorTimeLocation = gl.getUniformLocation(program, 'u_colorTime');
    const noiseMixLocation = gl.getUniformLocation(program, 'u_noiseMix');
    const globalBreathLocation = gl.getUniformLocation(program, 'u_globalBreath');
    const wavesActiveLocation = gl.getUniformLocation(program, 'u_wavesActive');

    // Animation state flags
    let noiseEnabled = true;
    let colorAnimEnabled = true;
    let wavesEnabled = true;

    let noiseLevel = 1.0;
    let waveTime = 0.0;
    let colorTime = 0.0;
    let lastTimestamp = performance.now();
    let rafId = null;

    // FPS tracking state
    let frameCount = 0;
    let lastFpsUpdate = lastTimestamp;

    function resizeCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const width = Math.floor(window.innerWidth * dpr);
        const height = Math.floor(window.innerHeight * dpr);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
            gl.viewport(0, 0, width, height);
            gl.uniform2f(resolutionLocation, width, height);
        }
    }

    window.addEventListener('resize', resizeCanvas, { passive: true });
    resizeCanvas();

    function drawFrame(currentWaveTime, currentColorTime, currentNoiseLevel, wavesOn) {
        const rawCycle = 0.5 - 0.5 * Math.cos(currentWaveTime * 0.25);
        const edge0 = 0.15;
        const edge1 = 0.85;
        const t = Math.max(0.0, Math.min(1.0, (rawCycle - edge0) / (edge1 - edge0)));
        const smoothNoiseCycle = t * t * (3.0 - 2.0 * t);

        const effectiveNoiseMix = smoothNoiseCycle * currentNoiseLevel;
        const globalBreath = 0.9 + 0.12 * Math.sin(currentWaveTime * 0.42);

        gl.uniform1f(waveTimeLocation, currentWaveTime);
        gl.uniform1f(colorTimeLocation, currentColorTime);
        gl.uniform1f(noiseMixLocation, effectiveNoiseMix);
        gl.uniform1f(globalBreathLocation, globalBreath);
        gl.uniform1f(wavesActiveLocation, wavesOn ? 1.0 : 0.0);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Build HUD controls
    const noiseBtn = createPillButton(labels.noise, labels.noiseTitle, true, (state) => {
        noiseEnabled = state;
    });

    const colorBtn = createPillButton(labels.color, labels.colorTitle, true, (state) => {
        colorAnimEnabled = state;
    });

    createPillButton(labels.waves, labels.wavesTitle, true, (state) => {
        wavesEnabled = state;
        noiseBtn.disabled = !wavesEnabled;
        colorBtn.disabled = !wavesEnabled;

        if (!wavesEnabled) {
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            fpsEl.textContent = `${labels.fpsPrefix}: ${labels.offStatus}`;
            drawFrame(waveTime, colorTime, 0.0, false);
        } else {
            lastTimestamp = performance.now();
            lastFpsUpdate = lastTimestamp;
            frameCount = 0;
            fpsEl.textContent = `${labels.fpsPrefix}: --`;
            rafId = requestAnimationFrame(render);
        }
    });

    document.body.appendChild(hudBar);

    function render(now) {
        if (!wavesEnabled) return;

        const dt = Math.min((now - lastTimestamp) * 0.001, 0.1);
        lastTimestamp = now;

        waveTime += dt;
        if (colorAnimEnabled) {
            colorTime += dt;
        }

        // Smooth fade in/out when toggling noise
        const targetNoise = noiseEnabled ? 1.0 : 0.0;
        noiseLevel += (targetNoise - noiseLevel) * Math.min(1.0, dt * 4.5);
        if (Math.abs(targetNoise - noiseLevel) < 0.002) {
            noiseLevel = targetNoise;
        }

        // Update FPS badge every 500ms
        frameCount++;
        const fpsElapsed = now - lastFpsUpdate;
        if (fpsElapsed >= 500) {
            const fps = Math.round((frameCount * 1000) / fpsElapsed);
            fpsEl.textContent = `${labels.fpsPrefix}: ${fps}`;
            frameCount = 0;
            lastFpsUpdate = now;
        }

        drawFrame(waveTime, colorTime, noiseLevel, true);
        rafId = requestAnimationFrame(render);
    }

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && wavesEnabled) {
            lastTimestamp = performance.now();
            lastFpsUpdate = lastTimestamp;
            frameCount = 0;
        }
    });

    rafId = requestAnimationFrame(render);
})();
