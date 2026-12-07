const canvas = document.getElementById('webgl-canvas');
const gl = canvas ? canvas.getContext('webgl') : null;

if (!gl) {
    console.warn('WebGL not supported, falling back to static dark background.');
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
            
            // Deep dark cyber background with subtle violet-indigo radial glow
            vec3 bgColor = vec3(0.014, 0.012, 0.036) + vec3(0.015, 0.008, 0.035) * (1.0 - length(uv * 0.55));
            vec3 finalColor = bgColor;

            // Smooth anti-aliased cyber grid (WebGL 1.0 compatible, no fwidth)
            float gridScale = 4.0;
            vec2 gridPos = uv * gridScale - 0.5;
            vec2 gridDist = abs(fract(gridPos) - 0.5);
            float linePx = min(gridDist.x, gridDist.y) * (minRes / (2.0 * gridScale));
            float gridLine = 1.0 - smoothstep(0.0, 1.5, linePx);
            finalColor += vec3(0.08, 0.14, 0.24) * gridLine * 0.45;

            // Layer 6 slow, smooth glowing violet-to-emerald cyber waves
            for (float i = 1.0; i <= 6.0; i++) {
                // Slowed down speed and smoothed frequency harmonics
                float speed = u_time * (0.14 + i * 0.045);
                float freq = 1.15 + i * 0.28;
                float amp = 0.28 / (i * 0.42);
                float yOffset = (i - 3.5) * 0.14;

                // Gentle, fluid harmonic wave motion
                float wave = sin(uv.x * freq + speed + i * 0.8) * amp 
                           + cos(uv.x * (freq * 0.45) - speed * 0.65) * (amp * 0.45);
                
                float dist = abs(uv.y - wave - yOffset);
                
                // High-intensity neon core + wide atmospheric bloom
                float coreGlow = pow(0.0085 / (dist + 0.0035), 1.35);
                float softBloom = 0.045 / (dist + 0.045);
                float totalGlow = coreGlow * 0.7 + softBloom * 0.45;

                // Smooth violet to emerald gradient across wave layers
                vec3 violetColor = vec3(0.58, 0.12, 0.98);
                vec3 emeraldColor = vec3(0.02, 0.95, 0.62);
                vec3 waveColor = mix(violetColor, emeraldColor, (i - 1.0) / 5.0);
                
                finalColor += waveColor * totalGlow;
            }

            // Soft filmic tone mapping for rich highlights without harsh clipping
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
            const positions = [
                -1.0, -1.0,
                 1.0, -1.0,
                -1.0,  1.0,
                -1.0,  1.0,
                 1.0, -1.0,
                 1.0,  1.0,
            ];
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);

            const positionLocation = gl.getAttribLocation(program, 'a_position');
            const resolutionLocation = gl.getUniformLocation(program, 'u_resolution');
            const timeLocation = gl.getUniformLocation(program, 'u_time');

            function resizeCanvas() {
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                canvas.width = window.innerWidth * dpr;
                canvas.height = window.innerHeight * dpr;
                gl.viewport(0, 0, canvas.width, canvas.height);
            }
            window.addEventListener('resize', resizeCanvas);
            resizeCanvas();

            function render(now) {
                const timeInSeconds = now * 0.001;

                gl.useProgram(program);

                gl.enableVertexAttribArray(positionLocation);
                gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
                gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

                gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
                gl.uniform1f(timeLocation, timeInSeconds);

                gl.drawArrays(gl.TRIANGLES, 0, 6);

                requestAnimationFrame(render);
            }

            requestAnimationFrame(render);
        }
    }
}
