'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Application,
  Assets,
  Container,
  DisplacementFilter,
  Sprite,
} from 'pixi.js';
import { getShojiVisualParameters } from './shojiVisualParameters';
import { createShojiTextureLayers } from './shojiTextureLayers';
import styles from './shoji-feedback.module.css';

const IMAGE_PATH = '/materials/shoji-paper.jpg';
const INITIAL_ROUGHNESS = 22;
const MAX_MAP_MOTION = 0.8;

export default function ShojiFeedback() {
  const canvasHostRef = useRef(null);
  const appRef = useRef(null);
  const visualParametersRef = useRef(getShojiVisualParameters(INITIAL_ROUGHNESS));
  const visualElementsRef = useRef(null);
  const syncAnimationRef = useRef(() => {});
  const roughnessRef = useRef(INITIAL_ROUGHNESS);
  const [roughness, setRoughness] = useState(INITIAL_ROUGHNESS);
  const [imageError, setImageError] = useState('');
  const [renderError, setRenderError] = useState('');

  const applyVisualParameters = useCallback((value) => {
    const parameters = getShojiVisualParameters(value);
    visualParametersRef.current = parameters;

    const visualElements = visualElementsRef.current;
    if (!visualElements) return;

    const {
      displacement,
      fiberSprite,
      reliefSprite,
      grainSprite,
      lightingSprite,
    } = visualElements;
    displacement.scale.x = parameters.displacementX;
    displacement.scale.y = parameters.displacementY;
    fiberSprite.alpha = parameters.fiberOpacity;
    reliefSprite.alpha = parameters.reliefOpacity;
    grainSprite.alpha = parameters.grainOpacity;
    lightingSprite.alpha = parameters.directionalLight;
    syncAnimationRef.current();

    if (!appRef.current?.ticker.started) {
      appRef.current?.render();
    }
  }, []);

  const handleRoughnessChange = useCallback((event) => {
    const value = Number(event.target.value);
    roughnessRef.current = value;
    setRoughness(value);
    applyVisualParameters(value);
  }, [applyVisualParameters]);

  useEffect(() => {
    let disposed = false;
    let app;
    let initialized = false;
    let resizeObserver;
    let ownedTextures = [];
    let removeMotionPreferenceListener = () => {};
    let mapSprite;
    let photoLayer;
    let motionPreference;
    const destroyOwnedTextures = () => {
      for (const texture of ownedTextures) {
        texture.destroy(true);
      }
      ownedTextures = [];
    };

    async function initialize() {
      let photoTexture;
      try {
        photoTexture = await Assets.load(IMAGE_PATH);
        if (disposed) return;
      } catch (error) {
        if (!disposed) {
          setImageError(
            error instanceof Error ? error.message : 'The Shoji paper image could not be loaded.'
          );
        }
        return;
      }

      try {
        const host = canvasHostRef.current;
        if (!host) return;

        const bounds = host.getBoundingClientRect();
        app = new Application();
        await app.init({
          width: Math.max(1, Math.round(bounds.width)),
          height: Math.max(1, Math.round(bounds.height)),
          antialias: true,
          autoDensity: true,
          backgroundAlpha: 0,
          autoStart: false,
          preference: 'webgl',
          resolution: Math.min(window.devicePixelRatio || 1, 2),
        });
        app.ticker.maxFPS = 30;
        initialized = true;

        if (disposed) {
          app.destroy({ removeView: true });
          return;
        }

        const image = new Sprite(photoTexture);
        const imageLayer = new Container();
        photoLayer = new Container();
        const textureLayers = createShojiTextureLayers(photoTexture);
        ownedTextures.push(...Object.values(textureLayers));
        const displacementMap = new Sprite(textureLayers.displacement);
        const fiberSprite = new Sprite(textureLayers.fiber);
        const reliefSprite = new Sprite(textureLayers.relief);
        const grainSprite = new Sprite(textureLayers.grain);
        const lightingSprite = new Sprite(textureLayers.lighting);
        mapSprite = displacementMap;
        const displacement = new DisplacementFilter({
          sprite: mapSprite,
          scale: { x: 0.1, y: 0.1 },
        });
        photoLayer.filters = [displacement];
        photoLayer.addChild(image);
        imageLayer.addChild(
          photoLayer,
          fiberSprite,
          reliefSprite,
          grainSprite,
          lightingSprite
        );
        app.stage.addChild(displacementMap, imageLayer);
        appRef.current = app;
        visualElementsRef.current = {
          displacement,
          fiberSprite,
          reliefSprite,
          grainSprite,
          lightingSprite,
        };

        const updateSceneSize = (width, height) => {
          if (!width || !height) return;

          app.renderer.resize(width, height);
          const imageScale = Math.max(
            width / photoTexture.width,
            height / photoTexture.height
          );
          image.anchor.set(0.5);
          image.position.set(width / 2, height / 2);
          image.scale.set(imageScale);
          photoLayer.filterArea = app.screen;
          for (const overlay of [fiberSprite, reliefSprite, grainSprite, lightingSprite]) {
            overlay.anchor.set(0.5);
            overlay.position.set(width / 2, height / 2);
            overlay.scale.set(imageScale);
          }
          mapSprite.width = width * 1.6;
          mapSprite.height = height * 1.6;
          mapSprite.position.set(-width * 0.3, -height * 0.3);
        };

        host.replaceChildren(app.canvas);
        updateSceneSize(bounds.width, bounds.height);
        resizeObserver = new ResizeObserver((entries) => {
          const entry = entries[0];
          if (entry) {
            updateSceneSize(entry.contentRect.width, entry.contentRect.height);
          }
        });
        resizeObserver.observe(host);

        motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
        const animateMap = (ticker) => {
          const amplitude = visualParametersRef.current.motionAmplitude * MAX_MAP_MOTION;
          if (motionPreference.matches || amplitude === 0) return;
          const elapsed = ticker.lastTime;
          mapSprite.x =
            -app.screen.width * 0.3 + Math.sin(elapsed * 0.00012) * amplitude;
          mapSprite.y =
            -app.screen.height * 0.3 + Math.cos(elapsed * 0.00009) * amplitude * 0.7;
        };

        const updateAnimation = () => {
          const shouldAnimate =
            !motionPreference.matches &&
            visualParametersRef.current.motionAmplitude > 0;
          if (shouldAnimate && !app.ticker.started) {
            app.start();
          } else if (!shouldAnimate && app.ticker.started) {
            app.stop();
            app.render();
          }
        };

        app.ticker.add(animateMap);
        syncAnimationRef.current = updateAnimation;
        motionPreference.addEventListener('change', updateAnimation);
        removeMotionPreferenceListener = () => {
          motionPreference.removeEventListener('change', updateAnimation);
        };
        applyVisualParameters(roughnessRef.current);
      } catch (error) {
        resizeObserver?.disconnect();
        removeMotionPreferenceListener();
        if (photoLayer) {
          photoLayer.filters = null;
        }
        if (app?.renderer) {
          app.destroy({ removeView: true }, { children: true });
          app = undefined;
          initialized = false;
        } else if (app?.stage) {
          app.stage.destroy({ children: true });
          app = undefined;
        }
        removeMotionPreferenceListener = () => {};
        destroyOwnedTextures();
        if (!disposed) {
          setRenderError(
            error instanceof Error
              ? error.message
              : 'PixiJS could not initialize the Shoji paper effect.'
          );
        }
      }
    }

    void initialize();

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      removeMotionPreferenceListener();
      if (visualElementsRef.current) {
        photoLayer.filters = null;
      }
      if (app && initialized) {
        app.destroy({ removeView: true }, { children: true });
      }
      destroyOwnedTextures();
      appRef.current = null;
      visualElementsRef.current = null;
      syncAnimationRef.current = () => {};
    };
  }, [applyVisualParameters]);

  useEffect(() => {
    roughnessRef.current = roughness;
    applyVisualParameters(roughness);
  }, [applyVisualParameters, roughness]);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.wordmark} href="/" aria-label="SPACEE home">SPACEE</Link>
        <p>Material / Sensory study</p>
        <span>Prototype 01</span>
      </header>

      <section className={styles.study} aria-labelledby="study-title">
        <div className={styles.intro}>
          <p className={styles.kicker}>01 / Shoji paper — 障子紙</p>
          <h1 id="study-title">A quiet study<br />in <em>texture.</em></h1>
          <p className={styles.description}>
            A familiar paper surface, seen a little differently. Move from smooth to rough
            and notice how its fibers begin to shift.
          </p>
        </div>

        <div className={styles.experiment}>
          <div className={styles.imageFrame}>
            {imageError ? (
              <div className={styles.placeholder} role="status">
                <span>IMAGE UNAVAILABLE / SHOJI 01</span>
                <strong>The Shoji paper photograph could not be displayed.</strong>
                <p>
                  {imageError} Check that <code>{IMAGE_PATH}</code> exists and is a readable
                  JPEG, then reload this study.
                </p>
              </div>
            ) : renderError ? (
              <div className={styles.placeholder} role="status">
                <span>RENDERING UNAVAILABLE / SHOJI 01</span>
                <strong>The photo loaded, but its visual effect could not start.</strong>
                <p>{renderError} Check WebGL support or reload this study.</p>
              </div>
            ) : (
              <div
                className={styles.canvasHost}
                ref={canvasHostRef}
                role="img"
                aria-label="Photograph of Shoji paper with a subtle, adjustable paper-fiber displacement effect"
              />
            )}
            <span className={styles.imageLabel}>Material scan / 001</span>
            <span className={styles.cornerIndex}>01</span>
          </div>

          <div className={styles.controls}>
            <div className={styles.controlHeading}>
              <label htmlFor="roughness">Surface character</label>
              <output htmlFor="roughness">{String(roughness).padStart(2, '0')}</output>
            </div>
            <input
              id="roughness"
              className={styles.slider}
              type="range"
              min="0"
              max="100"
              step="1"
              value={roughness}
              aria-valuetext={`${roughness} out of 100, ${roughness < 50 ? 'smooth' : 'rough'}`}
              onChange={handleRoughnessChange}
              disabled={Boolean(imageError || renderError)}
            />
            <div className={styles.rangeLabels} aria-hidden="true">
              <span>Smooth</span>
              <span>Rough</span>
            </div>
          </div>
        </div>

        <p className={styles.caption}>
          <span>Visual displacement only</span>
          <span>Drag or tap to explore</span>
        </p>
      </section>
    </main>
  );
}
