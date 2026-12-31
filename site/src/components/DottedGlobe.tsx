import { useEffect, useRef } from "react";
import { geoContains, geoGraticule, geoOrthographic, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import topology from "../data/countries-110m.json";
import { classifyCountry, type LawKind } from "../data/legalSystems";

type CountryFeature = Feature<Geometry, { name?: string }> & { id?: string };

type Dot = {
  lng: number;
  lat: number;
  kind: LawKind;
};

type Props = {
  theme: "light" | "dark";
  reducedMotion: boolean;
};

function readVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const dotCache = new Map<number, Dot[]>();

function getLandDots(step: number) {
  const cached = dotCache.get(step);
  if (cached) return cached;

  const countries = feature(
    topology as never,
    (topology as unknown as { objects: { countries: never } }).objects.countries,
  ) as unknown as FeatureCollection<Geometry, { name?: string }>;

  const features = countries.features as CountryFeature[];
  const dots: Dot[] = [];

  for (const country of features) {
    const kind = classifyCountry(country.id, country.properties?.name);
    const [[minLng, minLat], [maxLng, maxLat]] = boundsOf(country);
    for (let lat = Math.max(-56, minLat); lat <= Math.min(78, maxLat); lat += step) {
      const lngStep = step / Math.max(0.28, Math.cos((lat * Math.PI) / 180));
      for (let lng = minLng; lng <= maxLng; lng += lngStep) {
        if (geoContains(country, [lng, lat])) {
          dots.push({ lng, lat, kind });
        }
      }
    }
  }

  dotCache.set(step, dots);
  return dots;
}

function boundsOf(country: CountryFeature): [[number, number], [number, number]] {
  let minLng = 180;
  let minLat = 90;
  let maxLng = -180;
  let maxLat = -90;

  const visit = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === "number" && typeof coords[1] === "number") {
      const lng = coords[0] as number;
      const lat = coords[1] as number;
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
      return;
    }
    for (const child of coords) visit(child);
  };

  if (country.geometry && "coordinates" in country.geometry) {
    visit(country.geometry.coordinates);
  }

  if (maxLng - minLng > 180) {
    return [
      [-180, minLat],
      [180, maxLat],
    ];
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function DottedGlobe({ theme, reducedMotion }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const dots = getLandDots(window.innerWidth < 720 ? 2.3 : 1.8);

    let width = 0;
    let height = 0;
    let radius = 0;
    const rotation: [number, number] = [-68, -28];
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let frame = 0;
    let running = true;

    const projection = geoOrthographic().clipAngle(90);
    const path = geoPath(projection, context);
    const graticule = geoGraticule().step([20, 20]);

    const resize = () => {
      const parent = canvas.parentElement;
      const available = parent?.clientWidth ?? 520;
      const size = Math.max(220, Math.min(available, 520));
      width = size;
      height = size;
      radius = size / 2.18;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      canvas.style.width = `${size}px`;
      canvas.style.height = "auto";
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      projection.scale(radius).translate([width / 2, height / 2]);
    };

    const draw = () => {
      const ocean = readVar("--globe-ocean") || (theme === "dark" ? "#0c0d0f" : "#efe8da");
      const line = readVar("--globe-line");
      const land = readVar("--globe-land");
      const civil = readVar("--globe-civil");
      const mixed = readVar("--globe-mixed");

      context.clearRect(0, 0, width, height);
      projection.rotate(rotation);

      context.beginPath();
      context.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
      context.fillStyle = ocean;
      context.fill();

      context.beginPath();
      path(graticule());
      context.strokeStyle = line;
      context.lineWidth = 1;
      context.stroke();

      context.beginPath();
      path({ type: "Sphere" });
      context.strokeStyle = line;
      context.lineWidth = 1.4;
      context.stroke();

      const scale = projection.scale() / radius;
      for (const dot of dots) {
        const projected = projection([dot.lng, dot.lat]);
        if (!projected) continue;
        const [x, y] = projected;
        const dx = x - width / 2;
        const dy = y - height / 2;
        if (dx * dx + dy * dy > radius * radius) continue;
        context.beginPath();
        context.arc(x, y, (dot.kind === "other" ? 1.05 : 1.35) * scale, 0, Math.PI * 2);
        context.fillStyle = dot.kind === "civil" ? civil : dot.kind === "mixed" ? mixed : land;
        context.fill();
      }
    };

    const tick = () => {
      if (!running) return;
      if (!dragging && !reducedMotion) rotation[0] += 0.18;
      draw();
      frame = requestAnimationFrame(tick);
    };

    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      rotation[0] += dx * 0.35;
      rotation[1] = Math.max(-80, Math.min(80, rotation[1] - dy * 0.35));
    };

    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    };

    resize();
    draw();
    frame = requestAnimationFrame(tick);

    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    return () => {
      running = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
    };
  }, [theme, reducedMotion]);

  return <canvas ref={canvasRef} aria-label="Interactive globe highlighting civil-law jurisdictions" />;
}
