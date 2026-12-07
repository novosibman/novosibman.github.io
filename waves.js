const canvas = document.getElementById('webgl-canvas');
const gl = canvas ? canvas.getContext('webgl') : null;

if (!gl) {
    if (canvas) {
        console.warn('WebGL not supported, falling back to static dark background.');
    }
} else {
    const vertexShaderSource = `
        attribute vec2 a_position;
        void main() {
            gl_Position = vec4(a_position, 0.0, 1.0);
        }
    `;

    const fragmentShaderSource = `
        precision highp float;
        uniform vec2 u_resolution;
        uniform float u_time;

        void main() {
            float minRes = min(u_resolution.x, u_resolution.y);
            vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / minRes;

            // Deep dark indigo/emerald cyber background
            vec3 bgColor = vec3(0.012, 0.015, 0.045) + vec3(0.015, 0.008, 0.04) * (1.0 - length(uv * 0.5));
            vec3 finalColor = bgColor;

            // Analytical anti-aliased grid (WebGL 1.0 safe)
            float gridScale = 4.0;
            vec2 gridUV = uv * gridScale - 0.5;
            vec2 gridDist = abs(fract(gridUV) - 0.5);
            float pixelSize = (2.0 * gridScale) / minRes;
            vec2 gridAA = smoothstep(pixelSize * 1.6, 0.0, gridDist);
            float gridLine = max(gridAA.x, gridAA.y);
            finalColor += vec3(0.06, 0.08, 0.22) * gridLine * 0.55;

            // 6 layered neon waves with violet-to-emerald gradient
            for (float i = 1.0; i <= 6.0; i++) {
                float speed = u_time * (0.4 + i * 0.12);
                float freq = 1.5 + i * 0.45;
                float amp = 0.25 / (i * 0.45);
                float yOffset = (i - 3.5) * 0.14;

                float wave = sin(uv.x * freq + speed + i) * amp
                           + cos(uv.x * (freq * 0.5) - speed * 0.8) * (amp * 0.5);

                float dist = abs(uv.y - wave - yOffset);

                // Intense neon core + wide soft bloom halo
                float coreGlow = 0.008 / (dist + 0.0035);
                coreGlow = pow(coreGlow, 1.35);
                float softBloom = 0.032 / (dist + 0.025);

                float intensity = coreGlow * 0.7 + softBloom * 0.45;

                // Shift from deep violet/magenta through electric blue to bright emerald
                float t = (i - 1.0) / 5.0;
                vec3 violetColor = vec3(0.58, 0.12, 0.98);
                vec3 emeraldColor = vec3(0.02, 0.95, 0.62);
                vec3 waveColor = mix(violetColor, emeraldColor, t);

                finalColor += waveColor * intensity;
            }

            // Smooth tone mapping to prevent harsh white clipping while preserving neon brightness
            finalColor = 1.0 - exp(-finalColor * 1.15);

            gl_FragColor = vec4(finalColor, 1.0);
        }
    `;

    function createShader(gl, type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error('Shader compile error:', gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);

    if (vertexShader && fragmentShader) {
        const program = gl.createProgram();
        gl.attachShader(program, vertexShader);
        gl.attachShader(program, fragmentShader);
        gl.linkProgram(program);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error('Program link error:', gl.getProgramInfoLog(program));
        } else {
            const positionBuffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
            const positions = new Float32Array([
                -1.0, -1.0,
                 1.0, -1.0,
                -1.0,  1.0,
                -1.0,  1.0,
                 1.0, -1.0,
                 1.0,  1.0,
            ]);
            gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

            const positionLocation = gl.getAttribLocation(program, 'a_position');
            const resolutionLocation = gl.getUniformLocation(program, 'u_resolution');
            const timeLocation = gl.getUniformLocation(program, 'u_time');

            function resizeCanvas() {
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                canvas.width = Math.floor(window.innerWidth * dpr);
                canvas.height = Math.floor(window.innerHeight * dpr);
                gl.viewport(0, 0, canvas.width, canvas.height);
            }

            window.addEventListener('resize', resizeCanvas);
            resizeCanvas();

            const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            function render(now) {
                const timeInSeconds = prefersReducedMotion ? 1.5 : now * 0.001;

                gl.useProgram(program);

                gl.enableVertexAttribArray(positionLocation);
                gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
                gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

                gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
                gl.uniform1f(timeLocation, timeInSeconds);

                gl.drawArrays(gl.TRIANGLES, 0, 6);

                if (!prefersReducedMotion) {
                    requestAnimationFrame(render);
                }
            }

            requestAnimationFrame(render);
        }
    }
}
