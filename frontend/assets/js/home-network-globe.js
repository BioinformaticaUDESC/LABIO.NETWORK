import * as THREE from "./vendor-three.module.min.js";

const stage = document.querySelector(".network-earth__globe-stage");
const mount = stage?.querySelector("[data-earth-canvas]");
const mobileBadge = stage?.querySelector('[data-network-device="mobile"]');

if (stage && mount) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 100);
  camera.position.set(0, 0, 8.4);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  mount.appendChild(renderer.domElement);

  const globe = new THREE.Group();
  globe.rotation.order = "YXZ";
  globe.rotation.x = -.12;
  globe.rotation.y = -.65;
  globe.rotation.z = -.10;
  scene.add(globe);

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  let targetX = globe.rotation.x;
  let targetY = globe.rotation.y;
  let velocityX = 0;
  let velocityY = 0;
  let pointerId = null;
  let lastX = 0;
  let lastY = 0;
  let visible = true;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x183047, 2.05));
  const keyLight = new THREE.DirectionalLight(0xffffff, 3.1);
  keyLight.position.set(-4, 4, 7);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x31d5a0, .9);
  rimLight.position.set(5, 1, -4);
  scene.add(rimLight);

  const sphereGeometry = new THREE.SphereGeometry(2.5, 96, 64);
  const texture = new THREE.TextureLoader().load(
    "assets/images/labio-earth-texture.webp",
    loaded => {
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      loaded.needsUpdate = true;
      stage.classList.add("is-webgl-ready");
    }
  );

  const earth = new THREE.Mesh(sphereGeometry, new THREE.MeshStandardMaterial({
    map: texture,
    color: 0xffffff,
    roughness: .78,
    metalness: .02
  }));
  globe.add(earth);

  const grid = new THREE.Mesh(
    new THREE.SphereGeometry(2.512, 48, 32),
    new THREE.MeshBasicMaterial({ color: 0x33cf9a, wireframe: true, transparent: true, opacity: .025 })
  );
  globe.add(grid);

  const marker = new THREE.Group();
  const markerCore = new THREE.Mesh(
    new THREE.SphereGeometry(.055, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0x22e19b })
  );
  const markerRing = new THREE.Mesh(
    new THREE.TorusGeometry(.13, .014, 10, 42),
    new THREE.MeshBasicMaterial({ color: 0x28db9c, transparent: true, opacity: .9 })
  );
  marker.add(markerCore, markerRing);
  globe.add(marker);

  const markerGlow = new THREE.PointLight(0x1fe39a, 5.5, 1.7, 2);
  marker.add(markerGlow);

  const markerWorld = new THREE.Vector3();
  const markerScreen = new THREE.Vector3();
  const syncMarkerBadge = () => {
    if (!mobileBadge) return;
    marker.getWorldPosition(markerWorld);
    markerScreen.copy(markerWorld).project(camera);
    const x = (markerScreen.x * .5 + .5) * 100;
    const y = (-markerScreen.y * .5 + .5) * 100;
    const onFront = markerWorld.z > .18 && x > 8 && x < 92 && y > 10 && y < 94;
    mobileBadge.style.setProperty("--marker-x", `${x.toFixed(2)}%`);
    mobileBadge.style.setProperty("--marker-y", `${y.toFixed(2)}%`);
    mobileBadge.classList.toggle("is-marker-visible", onFront);
  };

  const latLonToVector = (latitude, longitude, radius = 2.535) => {
    const lat = THREE.MathUtils.degToRad(latitude);
    const lon = THREE.MathUtils.degToRad(longitude);
    return new THREE.Vector3(
      radius * Math.cos(lat) * Math.cos(lon),
      radius * Math.sin(lat),
      -radius * Math.cos(lat) * Math.sin(lon)
    );
  };

  const positionMarker = (latitude, longitude, contributors = 1, focus = false) => {
    const position = latLonToVector(latitude, longitude);
    marker.position.copy(position);
    marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), position.clone().normalize());
    marker.userData.weight = Math.min(1.65, 1 + Math.log10(Math.max(1, contributors)) * .22);
    if (focus) {
      targetX = clamp(THREE.MathUtils.degToRad(latitude), -1.08, 1.08);
      targetY = -Math.PI / 2 - THREE.MathUtils.degToRad(longitude);
      velocityX = 0;
      velocityY = 0;
    }
  };

  positionMarker(-27.0, -50.5, 1, true);
  let activeClusterKey = "origin-br";

  const readCoordinate = (node, keys) => {
    for (const key of keys) {
      const value = key.includes(".")
        ? key.split(".").reduce((current, part) => current?.[part], node)
        : node?.[key];
      if (Number.isFinite(Number(value))) return Number(value);
    }
    return null;
  };

  window.addEventListener("labio-network:update", event => {
    const nodes = event.detail?.nodes || [];
    const clusters = new Map();
    nodes.forEach(node => {
      const latitude = readCoordinate(node, ["latitude", "lat", "location.latitude", "location.lat"]);
      const longitude = readCoordinate(node, ["longitude", "lng", "lon", "location.longitude", "location.lng", "location.lon"]);
      if (latitude === null || longitude === null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
      const key = `${Math.round(latitude / 5) * 5}:${Math.round(longitude / 5) * 5}`;
      const cluster = clusters.get(key) || { key, latitude: 0, longitude: 0, count: 0 };
      cluster.latitude += latitude;
      cluster.longitude += longitude;
      cluster.count += 1;
      clusters.set(key, cluster);
    });
    const busiest = [...clusters.values()].sort((a, b) => b.count - a.count)[0];
    if (busiest) {
      const shouldFocus = busiest.key !== activeClusterKey;
      activeClusterKey = busiest.key;
      positionMarker(
        busiest.latitude / busiest.count,
        busiest.longitude / busiest.count,
        busiest.count,
        shouldFocus
      );
    }
  });

  const resize = () => {
    const size = Math.max(1, stage.clientWidth);
    renderer.setSize(size, size, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage);
  resize();

  stage.addEventListener("pointerdown", event => {
    if (event.button !== undefined && event.button !== 0) return;
    pointerId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    velocityX = 0;
    velocityY = 0;
    stage.classList.add("is-dragging", "has-interacted");
    stage.setPointerCapture?.(event.pointerId);
  });

  stage.addEventListener("pointermove", event => {
    if (event.pointerId !== pointerId) return;
    const deltaX = event.clientX - lastX;
    const deltaY = event.clientY - lastY;
    velocityY = deltaX * .007;
    velocityX = deltaY * .0055;
    targetY += velocityY;
    targetX = clamp(targetX + velocityX, -1.08, 1.08);
    lastX = event.clientX;
    lastY = event.clientY;
  });

  const release = event => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    stage.classList.remove("is-dragging");
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);
  stage.addEventListener("lostpointercapture", () => {
    pointerId = null;
    stage.classList.remove("is-dragging");
  });

  stage.addEventListener("keydown", event => {
    const step = .14;
    if (event.key === "ArrowLeft") targetY -= step;
    else if (event.key === "ArrowRight") targetY += step;
    else if (event.key === "ArrowUp") targetX = clamp(targetX - step, -1.08, 1.08);
    else if (event.key === "ArrowDown") targetX = clamp(targetX + step, -1.08, 1.08);
    else if (event.key === "Home") {
      targetX = -.12;
      targetY = -.65;
    } else return;
    event.preventDefault();
    stage.classList.add("has-interacted");
  });

  stage.addEventListener("dblclick", () => {
    targetX = -.12;
    targetY = -.65;
    velocityX = 0;
    velocityY = 0;
  });

  new IntersectionObserver(entries => {
    visible = entries[0]?.isIntersecting ?? true;
  }, { threshold: .05 }).observe(stage);

  const animate = () => {
    window.requestAnimationFrame(animate);
    if (!visible) return;

    if (pointerId === null) {
      velocityX *= .94;
      velocityY *= .94;
      targetX = clamp(targetX + velocityX, -1.08, 1.08);
      targetY += velocityY;
      if (!reducedMotion && Math.abs(velocityY) < .00035) targetY += .00115;
    }

    globe.rotation.x += (targetX - globe.rotation.x) * .13;
    globe.rotation.y += (targetY - globe.rotation.y) * .13;
    const pulse = 1 + Math.sin(performance.now() * .004) * .22;
    markerRing.scale.setScalar(pulse * marker.userData.weight);
    markerRing.material.opacity = .58 + Math.sin(performance.now() * .004) * .24;
    markerCore.scale.setScalar(marker.userData.weight);
    renderer.render(scene, camera);
    syncMarkerBadge();
  };
  animate();

  renderer.domElement.addEventListener("webglcontextlost", () => {
    stage.classList.remove("is-webgl-ready");
  });
}
