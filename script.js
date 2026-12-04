/* ==========================================================================
   KHALIL BENHASSEN — PORTFOLIO V2 INTERACTIVITY
   - Global cursor violet spotlight (auto-hidden over light Services & Expériences sheets)
   - WebGL Strictly Localized Face-Only Elastic Pull Engine (Bust Avatar)
   - Scroll-scrubbed About Me text illumination + 3D icon parallax
   - Video-v2 Scroll-scrubbed progressive reveal on Services & Expériences
   - Sticky stacking Bento Project cards
   - Contact modal (FormSubmit AJAX)
   ========================================================================== */

(() => {
  "use strict";

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ASSET_VER = "9";

  /* ------------------------------------------------------------------------
     1. GLOBAL CURSOR SPOTLIGHT (Mouse + Mobile Touch Follow + Hide over Light)
     ------------------------------------------------------------------------ */
  const spotlight = document.getElementById("cursor-spotlight");
  const lightSheets = Array.from(document.querySelectorAll(".light-sheet"));

  let targetX = window.innerWidth * 0.5;
  let targetY = window.innerHeight * 0.4;
  let currentX = targetX;
  let currentY = targetY;
  let hasPointerMoved = false;

  const moveSpotlightTo = (clientX, clientY) => {
    if (!spotlight || prefersReducedMotion) return;
    targetX = clientX;
    targetY = clientY;
    if (!hasPointerMoved) {
      hasPointerMoved = true;
      spotlight.classList.add("is-visible");
    }
    const overAnyLight = lightSheets.some((sheet) => {
      const r = sheet.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    });
    spotlight.classList.toggle("is-hidden-over-light", overAnyLight);
  };

  if (spotlight && !prefersReducedMotion) {
    const updateSpotlight = () => {
      currentX += (targetX - currentX) * 0.14;
      currentY += (targetY - currentY) * 0.14;
      spotlight.style.setProperty("--mx", `${currentX}px`);
      spotlight.style.setProperty("--my", `${currentY}px`);
      requestAnimationFrame(updateSpotlight);
    };
    requestAnimationFrame(updateSpotlight);

    window.addEventListener(
      "pointermove",
      (e) => {
        moveSpotlightTo(e.clientX, e.clientY);
      },
      { passive: true }
    );

    window.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches && e.touches[0]) {
          moveSpotlightTo(e.touches[0].clientX, e.touches[0].clientY);
        }
      },
      { passive: true }
    );

    window.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches && e.touches[0]) {
          moveSpotlightTo(e.touches[0].clientX, e.touches[0].clientY);
        }
      },
      { passive: true }
    );

    document.addEventListener("pointerleave", () => {
      spotlight.classList.remove("is-visible");
      hasPointerMoved = false;
    });
  }

  /* ------------------------------------------------------------------------
     2. INTERACTIVE 3D BUST AVATAR — STRICTLY LOCALIZED FACE-ONLY WEBGL ENGINE
     ------------------------------------------------------------------------ */
  const avatarStage = document.getElementById("avatar-stage");
  const avatarStack = document.getElementById("avatar-stack");
  const avatarCanvas = document.getElementById("avatar-canvas");
  const avatarFallback = document.getElementById("avatar-fallback");

  if (avatarStage && avatarStack && avatarCanvas) {
    const AVATAR_STATES = [
      "neutral",
      "gaze_left",
      "gaze_right",
      "gaze_up",
      "gaze_down",
      "gaze_up_left",
      "gaze_up_right",
      "gaze_down_left",
      "gaze_down_right",
      "blink",
      "wink_left",
      "wink_right",
      "cross_eyed",
      "pout",
      "worried",
      "surprised",
      "grimace",
      "angry",
    ];

    const zones = Array.from(avatarStack.querySelectorAll(".face-zone"));

    // --- State Machine ---
    let activeState = "neutral";
    let prevState = "neutral";
    let blendFactor = 1.0;
    let blendStartTime = 0;
    const BLEND_DURATION_MS = 85;

    let gazeState = "neutral";
    let hoveredZoneState = null;
    let lockedReaction = null;
    let reactionTimer = null;
    let followUpTimer = null;
    let blinkTimer = null;
    let isBlinking = false;
    let clickCycleIndex = 0;

    // --- Strictly Localized Elastic Pull & Spring-Damper Physics ---
    let isDragging = false;
    let activePointerId = null;
    let dragStartClientX = 0;
    let dragStartClientY = 0;
    let maxDragPx = 0;

    let grabU = 0.5;
    let grabV = 0.38;
    let pullX = 0;
    let pullY = 0;
    let targetPullX = 0;
    let targetPullY = 0;
    let velX = 0;
    let velY = 0;

    const SPRING_STIFFNESS = 340;
    const SPRING_DAMPING = 13.0;
    const PAD_SCALE = 1.48;

    const POKE_REACTIONS = [
      { state: "surprised", duration: 920 },
      { state: "grimace", duration: 980 },
      { state: "angry", duration: 1020 },
      { state: "cross_eyed", duration: 920 },
      { state: "wink_left", duration: 880 },
    ];

    // --- WebGL Setup (preserveDrawingBuffer: true prevents idle blanking) ---
    let gl = null;
    try {
      gl =
        avatarCanvas.getContext("webgl", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: true,
          preserveDrawingBuffer: true,
        }) ||
        avatarCanvas.getContext("experimental-webgl", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: true,
          preserveDrawingBuffer: true,
        });
    } catch (_) {
      gl = null;
    }

    const textures = new Map();
    const fallbackImages = new Map();
    let webglActive = false;
    let firstWebGLFrameDrawn = false;
    let program = null;
    let uniforms = null;
    let rafId = null;
    let lastFrameTime = performance.now();
    let needsRender = true;

    const VERT_SRC = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;

    // STRICTLY LOCALIZED LIQUIFY SHADER:
    // Tight Gaussian radius (0.145) + face-only anchor mask so ONLY the grabbed cheek/feature
    // stretches while shoulders, blazer, hair crown, and opposite cheek remain 100% anchored!
    const FRAG_SRC = `
      precision highp float;
      varying vec2 vUv;

      uniform sampler2D uTexPrev;
      uniform sampler2D uTexCurr;
      uniform float uBlend;
      uniform float uPadScale;
      uniform vec2 uGrab;
      uniform vec2 uPull;

      void main() {
        vec2 pCanvas = vec2(vUv.x, 1.0 - vUv.y);
        vec2 pStage = (pCanvas - 0.5) * uPadScale + 0.5;

        float pullLen = length(uPull);
        vec2 sampleStage = pStage;

        if (pullLen > 0.0001) {
          // Anchor displacement tightly around the grabbed facial point
          vec2 dragCenter = uGrab + uPull * 0.48;
          vec2 diff = pStage - dragCenter;
          float distSq = dot(diff, diff);

          // Surgical cheek-sized Gaussian kernel (only pulls the grabbed area!)
          float radius = 0.125;
          float localW = exp(-distSq / (2.0 * radius * radius));

          // Lock neck, shirt collar, and blazer shoulders completely still (y > 0.575 => weight 0)
          float faceMask = smoothstep(0.575, 0.48, pStage.y);

          float weight = localW * faceMask;
          sampleStage = pStage - uPull * weight;

          // Subtle volume-preserving skin pinch strictly inside the pulled patch
          vec2 pullDir = uPull / pullLen;
          vec2 perpDir = vec2(-pullDir.y, pullDir.x);
          float perpDist = dot(diff, perpDir);
          sampleStage += perpDir * (perpDist * pullLen * 0.42 * weight);
        }

        if (
          sampleStage.x <= 0.002 ||
          sampleStage.x >= 0.998 ||
          sampleStage.y <= 0.002 ||
          sampleStage.y >= 0.998
        ) {
          gl_FragColor = vec4(0.0);
          return;
        }

        vec2 texUv = vec2(sampleStage.x, 1.0 - sampleStage.y);
        vec4 cPrev = texture2D(uTexPrev, texUv);
        vec4 cCurr = texture2D(uTexCurr, texUv);

        gl_FragColor = mix(cPrev, cCurr, uBlend);
      }
    `;

    const compileShader = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const disableWebGLFallback = () => {
      webglActive = false;
      firstWebGLFrameDrawn = false;
      avatarStage.classList.remove("has-webgl");
      if (avatarFallback) {
        avatarFallback.src = `assets/avatar/${activeState}.webp?v=${ASSET_VER}`;
      }
    };

    const initWebGL = () => {
      if (!gl || gl.isContextLost()) return false;

      const vs = compileShader(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) return false;

      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        return false;
      }

      gl.useProgram(program);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const aPos = gl.getAttribLocation(program, "aPos");
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      uniforms = {
        uTexPrev: gl.getUniformLocation(program, "uTexPrev"),
        uTexCurr: gl.getUniformLocation(program, "uTexCurr"),
        uBlend: gl.getUniformLocation(program, "uBlend"),
        uPadScale: gl.getUniformLocation(program, "uPadScale"),
        uGrab: gl.getUniformLocation(program, "uGrab"),
        uPull: gl.getUniformLocation(program, "uPull"),
      };

      gl.uniform1i(uniforms.uTexPrev, 0);
      gl.uniform1i(uniforms.uTexCurr, 1);
      gl.uniform1f(uniforms.uPadScale, PAD_SCALE);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);

      webglActive = true;
      return true;
    };

    const uploadTexture = (stateName, img) => {
      if (!gl || !webglActive || gl.isContextLost()) return false;
      try {
        const tex = gl.createTexture();
        if (!tex) throw new Error("Texture alloc failed");
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        textures.set(stateName, tex);
        return true;
      } catch (_) {
        disableWebGLFallback();
        return false;
      }
    };

    const resizeCanvas = () => {
      if (!gl || !webglActive) return false;
      const rect = avatarCanvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (avatarCanvas.width !== w || avatarCanvas.height !== h) {
        avatarCanvas.width = w;
        avatarCanvas.height = h;
      }
      gl.viewport(0, 0, avatarCanvas.width, avatarCanvas.height);
      return true;
    };

    const drawWebGLFrame = () => {
      if (!gl || !webglActive || !program || gl.isContextLost()) return;
      const currTex = textures.get(activeState) || textures.get("neutral");
      const prevTex = textures.get(prevState) || currTex;
      if (!currTex) return;

      if (avatarCanvas.width < 10 || avatarCanvas.height < 10) {
        if (!resizeCanvas()) return;
      } else {
        gl.viewport(0, 0, avatarCanvas.width, avatarCanvas.height);
      }

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, prevTex);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, currTex);

      gl.uniform1f(uniforms.uBlend, blendFactor);
      gl.uniform2f(uniforms.uGrab, grabU, grabV);
      gl.uniform2f(uniforms.uPull, pullX, pullY);

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!firstWebGLFrameDrawn) {
        firstWebGLFrameDrawn = true;
        avatarStage.classList.add("has-webgl");
      }
    };

    const renderTick = (now) => {
      rafId = null;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      let keepRunning = false;

      if (blendFactor < 1.0) {
        blendFactor = Math.min(1.0, (now - blendStartTime) / BLEND_DURATION_MS);
        needsRender = true;
        if (blendFactor < 1.0) keepRunning = true;
      }

      if (isDragging) {
        const lerpRate = 1 - Math.exp(-28 * dt);
        pullX += (targetPullX - pullX) * lerpRate;
        pullY += (targetPullY - pullY) * lerpRate;
        velX = 0;
        velY = 0;
        needsRender = true;
        keepRunning = true;
      } else if (
        Math.abs(pullX) > 0.0003 ||
        Math.abs(pullY) > 0.0003 ||
        Math.abs(velX) > 0.0003 ||
        Math.abs(velY) > 0.0003
      ) {
        const ax = -SPRING_STIFFNESS * pullX - SPRING_DAMPING * velX;
        const ay = -SPRING_STIFFNESS * pullY - SPRING_DAMPING * velY;
        velX += ax * dt;
        velY += ay * dt;
        pullX += velX * dt;
        pullY += velY * dt;
        needsRender = true;
        keepRunning = true;
      } else if (pullX !== 0 || pullY !== 0) {
        pullX = 0;
        pullY = 0;
        velX = 0;
        velY = 0;
        needsRender = true;
      }

      if (needsRender) {
        drawWebGLFrame();
        needsRender = false;
      }

      if (keepRunning) {
        rafId = requestAnimationFrame(renderTick);
      }
    };

    const requestRenderLoop = () => {
      needsRender = true;
      if (rafId === null) {
        lastFrameTime = performance.now();
        rafId = requestAnimationFrame(renderTick);
      }
    };

    const setSpriteState = (nextState) => {
      if (nextState === activeState) return;
      prevState = activeState;
      activeState = nextState;
      blendFactor = 0.0;
      blendStartTime = performance.now();

      if (!webglActive && avatarFallback) {
        avatarFallback.src = `assets/avatar/${nextState}.webp?v=${ASSET_VER}`;
      } else {
        requestRenderLoop();
      }
    };

    const resolveAvatarState = () => {
      if (isDragging) {
        const pullMag = Math.hypot(targetPullX, targetPullY);
        setSpriteState(pullMag >= 0.042 ? "grimace" : "surprised");
        return;
      }
      if (lockedReaction) {
        setSpriteState(lockedReaction);
      } else if (hoveredZoneState) {
        setSpriteState(hoveredZoneState);
      } else if (isBlinking) {
        setSpriteState("blink");
      } else {
        setSpriteState(gazeState);
      }
    };

    const hasWebGL = initWebGL();
    if (hasWebGL) {
      resizeCanvas();
      window.addEventListener(
        "resize",
        () => {
          resizeCanvas();
          requestRenderLoop();
        },
        { passive: true }
      );

      if ("ResizeObserver" in window) {
        const ro = new ResizeObserver(() => {
          resizeCanvas();
          requestRenderLoop();
        });
        ro.observe(avatarCanvas);
      }

      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
          resizeCanvas();
          requestRenderLoop();
        }
      });

      avatarCanvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        disableWebGLFallback();
      });

      avatarCanvas.addEventListener("webglcontextrestored", () => {
        textures.clear();
        if (initWebGL()) {
          resizeCanvas();
          fallbackImages.forEach((img, stateName) => {
            if (img.complete && img.naturalWidth > 0) {
              uploadTexture(stateName, img);
            }
          });
          requestRenderLoop();
        }
      });
    }

    // Preload all 18 bust sprites cleanly (attach onload BEFORE setting src + check cache)
    const markLoaded = () => {
      requestAnimationFrame(() => {
        avatarStage.classList.add("is-loaded");
        requestRenderLoop();
      });
    };

    const handleSpriteReady = (stateName, img) => {
      if (webglActive && !textures.has(stateName)) {
        uploadTexture(stateName, img);
      }
      if (stateName === "neutral") {
        markLoaded();
      } else if (stateName === activeState) {
        requestRenderLoop();
      }
    };

    AVATAR_STATES.forEach((stateName) => {
      const img = new Image();
      img.decoding = "async";
      fallbackImages.set(stateName, img);

      img.addEventListener("load", () => handleSpriteReady(stateName, img), { once: true });
      img.src = `assets/avatar/${stateName}.webp?v=${ASSET_VER}`;

      if (img.complete && img.naturalWidth > 0) {
        handleSpriteReady(stateName, img);
      }
    });
    setTimeout(markLoaded, 650);

    // Facial hit-zone hover reactions
    zones.forEach((zone) => {
      zone.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "touch" || isDragging) return;
        hoveredZoneState = zone.dataset.zone;
        resolveAvatarState();
      });
      zone.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "touch") return;
        if (hoveredZoneState === zone.dataset.zone) {
          hoveredZoneState = null;
          resolveAvatarState();
        }
      });
    });

    // Eye-tracking origin calibrated to bust eye level (y = 33%)
    const updateGazeFromCoords = (clientX, clientY) => {
      if (isDragging) return;
      const rect = avatarStage.getBoundingClientRect();
      if (rect.bottom < -120 || rect.top > window.innerHeight + 120) return;

      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.33;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (!prefersReducedMotion) {
        const normX = Math.max(-1, Math.min(1, dx / (window.innerWidth * 0.45)));
        const normY = Math.max(-1, Math.min(1, dy / (window.innerHeight * 0.45)));
        avatarStage.style.setProperty("--glow-x", `${(normX * 22).toFixed(1)}px`);
        avatarStage.style.setProperty("--glow-y", `${(normY * 18).toFixed(1)}px`);
      }

      const deadzone = rect.width * 0.11;
      if (dist < deadzone) {
        gazeState = "neutral";
      } else {
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angle >= -22.5 && angle < 22.5) {
          gazeState = "gaze_right";
        } else if (angle >= 22.5 && angle < 67.5) {
          gazeState = "gaze_down_right";
        } else if (angle >= 67.5 && angle < 112.5) {
          gazeState = "gaze_down";
        } else if (angle >= 112.5 && angle < 157.5) {
          gazeState = "gaze_down_left";
        } else if (angle >= 157.5 || angle < -157.5) {
          gazeState = "gaze_left";
        } else if (angle >= -157.5 && angle < -112.5) {
          gazeState = "gaze_up_left";
        } else if (angle >= -112.5 && angle < -67.5) {
          gazeState = "gaze_up";
        } else {
          gazeState = "gaze_up_right";
        }
      }

      resolveAvatarState();
    };

    let touchGazeResetTimer = null;

    window.addEventListener(
      "pointermove",
      (e) => {
        if (isDragging) return;
        updateGazeFromCoords(e.clientX, e.clientY);
      },
      { passive: true }
    );

    // Mobile Touch Eye-Tracking: eyes immediately follow tap/drag anywhere on screen!
    const handleTouchGaze = (e) => {
      if (isDragging || !e.touches || !e.touches[0]) return;
      const t = e.touches[0];
      if (touchGazeResetTimer) {
        clearTimeout(touchGazeResetTimer);
        touchGazeResetTimer = null;
      }
      updateGazeFromCoords(t.clientX, t.clientY);
    };

    window.addEventListener("touchstart", handleTouchGaze, { passive: true });
    window.addEventListener("touchmove", handleTouchGaze, { passive: true });
    window.addEventListener(
      "touchend",
      () => {
        if (isDragging) return;
        if (touchGazeResetTimer) clearTimeout(touchGazeResetTimer);
        touchGazeResetTimer = setTimeout(() => {
          if (!isDragging && !lockedReaction) {
            gazeState = "neutral";
            resolveAvatarState();
          }
        }, 1600);
      },
      { passive: true }
    );

    document.addEventListener("pointerleave", () => {
      if (isDragging) return;
      gazeState = "neutral";
      hoveredZoneState = null;
      resolveAvatarState();
    });

    // --- Strictly Localized Face-Only Elastic Pull (Mouse + Touch) ---
    const clearReactionTimers = () => {
      if (reactionTimer) {
        clearTimeout(reactionTimer);
        reactionTimer = null;
      }
      if (followUpTimer) {
        clearTimeout(followUpTimer);
        followUpTimer = null;
      }
    };

    const triggerShortClickReaction = (clickU, clickV) => {
      const reaction = POKE_REACTIONS[clickCycleIndex % POKE_REACTIONS.length];
      clickCycleIndex += 1;

      clearReactionTimers();
      lockedReaction = reaction.state;
      resolveAvatarState();

      if (webglActive && !prefersReducedMotion) {
        grabU = clickU;
        grabV = clickV;
        const dirX = clickU >= 0.5 ? 1 : -1;
        velX = dirX * 1.15;
        velY = -0.55;
        requestRenderLoop();
      }

      reactionTimer = setTimeout(() => {
        lockedReaction = null;
        resolveAvatarState();
      }, reaction.duration);
    };

    avatarStage.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const rect = avatarStage.getBoundingClientRect();
      const rawU = (e.clientX - rect.left) / rect.width;
      const rawV = (e.clientY - rect.top) / rect.height;

      // Only allow elastic face pulling on the head/face region (not the blazer below y=0.64)
      if (rawV > 0.64 || rawU < 0.24 || rawU > 0.76) {
        return;
      }

      isDragging = true;
      activePointerId = e.pointerId;
      dragStartClientX = e.clientX;
      dragStartClientY = e.clientY;
      maxDragPx = 0;

      // Clamp grab anchor cleanly inside the face region
      grabU = Math.max(0.3, Math.min(0.7, rawU));
      grabV = Math.max(0.14, Math.min(0.56, rawV));

      targetPullX = 0;
      targetPullY = 0;
      clearReactionTimers();
      lockedReaction = null;

      avatarStage.classList.add("is-dragging");
      try {
        avatarStage.setPointerCapture(e.pointerId);
      } catch (_) {}

      resolveAvatarState();
      requestRenderLoop();
    });

    avatarStage.addEventListener("pointermove", (e) => {
      if (!isDragging || e.pointerId !== activePointerId) return;
      const rect = avatarStage.getBoundingClientRect();
      const dxPx = e.clientX - dragStartClientX;
      const dyPx = e.clientY - dragStartClientY;
      const distPx = Math.hypot(dxPx, dyPx);
      if (distPx > maxDragPx) maxDragPx = distPx;

      // Elastic localized rubber pull saturation (only pulls the grabbed cheek/zone!)
      const rawDx = dxPx / rect.width;
      const rawDy = dyPx / rect.height;
      const rawMag = Math.hypot(rawDx, rawDy);
      const maxPull = 0.23;
      const effMag = rawMag > 0.0001 ? maxPull * (1 - Math.exp(-rawMag / 0.19)) : 0;

      targetPullX = rawMag > 0.0001 ? (rawDx / rawMag) * effMag : 0;
      targetPullY = rawMag > 0.0001 ? (rawDy / rawMag) * effMag : 0;

      resolveAvatarState();
      requestRenderLoop();
    });

    const finishDrag = (e) => {
      if (!isDragging || (e.pointerId !== undefined && e.pointerId !== activePointerId)) return;
      isDragging = false;
      activePointerId = null;
      avatarStage.classList.remove("is-dragging");

      if (e.pointerId !== undefined) {
        try {
          avatarStage.releasePointerCapture(e.pointerId);
        } catch (_) {}
      }

      const wasRealPull = maxDragPx >= 10;
      targetPullX = 0;
      targetPullY = 0;

      if (wasRealPull) {
        clearReactionTimers();
        lockedReaction = "grimace";
        resolveAvatarState();
        requestRenderLoop();

        followUpTimer = setTimeout(() => {
          lockedReaction = "angry";
          resolveAvatarState();
          reactionTimer = setTimeout(() => {
            lockedReaction = null;
            resolveAvatarState();
          }, 880);
        }, 360);
      } else {
        triggerShortClickReaction(grabU, grabV);
      }
    };

    avatarStage.addEventListener("pointerup", finishDrag);
    avatarStage.addEventListener("pointercancel", finishDrag);

    avatarStage.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        triggerShortClickReaction(0.56, 0.42);
      }
    });

    // Natural periodic idle blinking
    const scheduleBlink = () => {
      const delay = 2600 + Math.random() * 3200;
      blinkTimer = setTimeout(() => {
        if (!isDragging && !lockedReaction && !hoveredZoneState) {
          isBlinking = true;
          resolveAvatarState();
          setTimeout(() => {
            isBlinking = false;
            resolveAvatarState();
          }, 145);
        }
        scheduleBlink();
      }, delay);
    };
    scheduleBlink();

    window.addEventListener("beforeunload", () => {
      if (blinkTimer) clearTimeout(blinkTimer);
      clearReactionTimers();
      if (rafId !== null) cancelAnimationFrame(rafId);
    });
  }

  /* ------------------------------------------------------------------------
     3. ABOUT ME — SCROLL-SCRUBBED WORD ILLUMINATION + 3D ICON PARALLAX
     ------------------------------------------------------------------------ */
  const aboutSection = document.getElementById("about");
  const aboutTextEl = document.getElementById("about-reveal-text");
  const floatingIcons = Array.from(document.querySelectorAll(".floating-icon"));

  let aboutWordSpans = [];
  if (aboutTextEl) {
    const rawWords = aboutTextEl.textContent.trim().split(/\s+/);
    aboutTextEl.innerHTML = rawWords
      .map((word) => `<span class="reveal-word">${word}</span>`)
      .join(" ");
    aboutWordSpans = Array.from(aboutTextEl.querySelectorAll(".reveal-word"));

    if (prefersReducedMotion) {
      aboutWordSpans.forEach((s) => s.classList.add("is-lit"));
    }
  }

  const updateAboutScroll = () => {
    if (!aboutSection) return;
    const rect = aboutSection.getBoundingClientRect();
    const vh = window.innerHeight;

    if (aboutWordSpans.length && !prefersReducedMotion) {
      const start = vh * 0.78;
      const end = vh * 0.16;
      const textRect = aboutTextEl.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, (start - textRect.top) / (start - end)));
      const litCount = Math.round(progress * aboutWordSpans.length);

      for (let i = 0; i < aboutWordSpans.length; i += 1) {
        aboutWordSpans[i].classList.toggle("is-lit", i < litCount);
      }
    }

    if (!prefersReducedMotion && rect.bottom > -100 && rect.top < vh + 100) {
      const centerOffset = rect.top + rect.height * 0.5 - vh * 0.5;
      floatingIcons.forEach((icon) => {
        const speed = parseFloat(icon.dataset.parallax || "0.12");
        const y = centerOffset * speed;
        const rot = centerOffset * speed * 0.04;
        icon.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;
      });
    }
  };

  /* ------------------------------------------------------------------------
     4. VIDEO-V2 ALTERNATING HORIZONTAL SLIDE-IN & SCROLL SCRUB (SERVICES & EXPÉRIENCES)
     ------------------------------------------------------------------------ */
  const scrubLists = Array.from(document.querySelectorAll(".editorial-list"));

  const updateScrubRows = () => {
    if (!scrubLists.length || prefersReducedMotion) return;
    const vh = window.innerHeight;
    const isMobile = window.innerWidth <= 768;
    // Wide scroll window (98% -> 36% of viewport) so 3-4 cascading rows visibly glide simultaneously
    const enterY = vh * 0.98;
    const focusY = vh * 0.36;

    // Odd rows (01, 03, 05) enter shifted LEFT and slide RIGHT;
    // Even rows (02, 04, 06) enter shifted RIGHT and slide LEFT (exact Video 2 motion!)
    const leftOffset = isMobile ? -40 : -92;
    const rightOffset = isMobile ? 48 : 112;

    scrubLists.forEach((list) => {
      const rows = Array.from(list.querySelectorAll(".scroll-scrub-row"));
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const rect = row.getBoundingClientRect();
        const rawT = (enterY - rect.top) / Math.max(1, enterY - focusY);
        const t = Math.max(0, Math.min(1, rawT));
        const eased = 1 - Math.pow(1 - t, 2.2);

        const startX = i % 2 === 0 ? leftOffset : rightOffset;
        const tx = (1 - eased) * startX;
        const ty = (1 - eased) * 24;
        const opacity = 0.14 + 0.86 * eased;
        const scale = 0.955 + 0.045 * eased;

        row.style.opacity = opacity.toFixed(3);
        row.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
      }
    });
  };

  /* ------------------------------------------------------------------------
     5. PROJECTS — STICKY STACKING CARD DECK SCALE COMPRESSION
     ------------------------------------------------------------------------ */
  const projectCards = Array.from(document.querySelectorAll(".project-card"));

  const updateProjectStack = () => {
    if (!projectCards.length || prefersReducedMotion) return;

    const total = projectCards.length;
    for (let i = 0; i < total; i += 1) {
      const card = projectCards[i];
      const nextCard = projectCards[i + 1];

      if (!nextCard) {
        card.style.transform = "scale(1)";
        card.style.filter = "brightness(1)";
        continue;
      }

      const cardRect = card.getBoundingClientRect();
      let overlapSum = 0;
      for (let j = i + 1; j < total; j += 1) {
        const laterRect = projectCards[j].getBoundingClientRect();
        const triggerDist = cardRect.height * 0.92;
        const dist = laterRect.top - cardRect.top;
        const ratio = Math.max(0, Math.min(1, 1 - dist / Math.max(triggerDist, 1)));
        overlapSum += ratio;
      }

      const scale = Math.max(0.86, 1 - overlapSum * 0.045);
      const brightness = Math.max(0.62, 1 - overlapSum * 0.14);
      card.style.transform = `scale(${scale.toFixed(4)})`;
      card.style.filter = `brightness(${brightness.toFixed(3)})`;
    }
  };

  let scrollTicking = false;
  const onScroll = () => {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(() => {
        updateAboutScroll();
        updateScrubRows();
        updateProjectStack();
        scrollTicking = false;
      });
    }
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  onScroll();

  /* ------------------------------------------------------------------------
     6. FOOTER SCROLL REVEAL
     ------------------------------------------------------------------------ */
  const revealEls = Array.from(document.querySelectorAll(".reveal-up"));
  if ("IntersectionObserver" in window && !prefersReducedMotion) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }

  /* ------------------------------------------------------------------------
     7. CONTACT MODAL & FORMSUBMIT AJAX
     ------------------------------------------------------------------------ */
  const modal = document.getElementById("contact-modal");
  const openTriggers = document.querySelectorAll("[data-open-contact]");
  const closeTriggers = document.querySelectorAll("[data-close-contact]");
  const contactForm = document.getElementById("contact-form");
  const submitBtn = document.getElementById("contact-submit");
  const formStatus = document.getElementById("form-status");

  const openModal = () => {
    if (!modal) return;
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    const firstInput = modal.querySelector('input[name="name"]');
    if (firstInput) setTimeout(() => firstInput.focus(), 120);
  };

  const closeModal = () => {
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  };

  openTriggers.forEach((el) => {
    el.addEventListener("click", openModal);
    if (el.getAttribute("role") === "button") {
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openModal();
        }
      });
    }
  });

  closeTriggers.forEach((el) => el.addEventListener("click", closeModal));

  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal && modal.classList.contains("is-open")) {
      closeModal();
    }
  });

  if (contactForm && submitBtn && formStatus) {
    contactForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const labelEl = submitBtn.querySelector(".btn-label");
      submitBtn.disabled = true;
      if (labelEl) labelEl.textContent = "ENVOI EN COURS...";
      formStatus.textContent = "";
      formStatus.className = "form-status";

      try {
        const response = await fetch("https://formsubmit.co/ajax/khalilbenhassen27@gmail.com", {
          method: "POST",
          headers: { Accept: "application/json" },
          body: new FormData(contactForm),
        });

        if (response.ok) {
          formStatus.textContent = "Merci ! Votre message a bien été envoyé.";
          formStatus.classList.add("is-success");
          contactForm.reset();
        } else {
          throw new Error("HTTP error");
        }
      } catch (_) {
        formStatus.textContent =
          "Impossible d'envoyer via le formulaire. Écrivez-moi directement à khalilbenhassen27@gmail.com.";
        formStatus.classList.add("is-error");
      } finally {
        submitBtn.disabled = false;
        if (labelEl) labelEl.textContent = "ENVOYER LE MESSAGE";
      }
    });
  }
})();
