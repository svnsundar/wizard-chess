import { PIECE_DETAIL, TARGET_FPS, type Quality } from '../director/sceneStore';
import { gameStore, netStore, sceneStore, useScene } from '../runtime';
import { assets } from '../pieces/assets';
import { speechSupported } from './VoiceControl';
import { showTitle } from './flow';

const QUALITIES: { id: Quality | 'auto'; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

function Toggle({ checked, onChange, label, hint, testId }: { checked: boolean; onChange: (on: boolean) => void; label: string; hint?: string; testId?: string }) {
  return (
    <label className="toggle-row">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <i className="switch" />
    </label>
  );
}

function Slider({ value, onChange, label, disabled }: { value: number; onChange: (v: number) => void; label: string; disabled?: boolean }) {
  return (
    <label className="slider-row">
      <span>{label}</span>
      <input type="range" min={0} max={100} step={1} value={Math.round(value * 100)} disabled={disabled} onChange={(e) => onChange(Number(e.target.value) / 100)} />
      <b>{Math.round(value * 100)}</b>
    </label>
  );
}

/** Graphics, camera, sound, controls and help, from the dock or the title screen. */
export function SettingsPanel() {
  const open = useScene((s) => s.settingsOpen);
  const s = useScene((st) => st.settings);
  const screen = useScene((st) => st.screen);
  if (!open) return null;
  const update = sceneStore.getState().updateSettings;
  const close = () => sceneStore.getState().openSettings(false);
  return (
    <div className="settings-backdrop" onClick={close}>
      <div className="panel settings" onClick={(e) => e.stopPropagation()} data-testid="settings">
        <h2>Settings</h2>

        <div className="settings-section">Graphics</div>
        <div className="seg quality-seg">
          {QUALITIES.map((q) => {
            const on = q.id === 'auto' ? s.qualityAuto : !s.qualityAuto && s.quality === q.id;
            return (
              <button
                key={q.id}
                className={on ? 'on' : ''}
                data-quality={q.id}
                onClick={() => update(q.id === 'auto' ? { qualityAuto: true } : { quality: q.id, qualityAuto: false })}
              >
                {q.id === 'auto' && s.qualityAuto ? `Auto (${s.quality})` : q.label}
              </button>
            );
          })}
        </div>
        {assets.hasModels && (
          <label className="slider-row fps-row">
            <span>
              Piece set
              <small>The model files in public/models, or the game's own statues.</small>
            </span>
            <span className="seg fps-seg">
              {(['models', 'builtin'] as const).map((p) => (
                <button key={p} className={s.pieceSet === p ? 'on' : ''} data-piece-set={p} onClick={() => update({ pieceSet: p })}>
                  {p === 'models' ? 'Models' : 'Built-in'}
                </button>
              ))}
            </span>
          </label>
        )}
        <label className="slider-row fps-row">
          <span>
            Piece detail
            <small>For both piece sets. Full draws every piece at its finest: carved stone and extra ornament on the built-in set, the original sculpts for models. Several times the triangles.</small>
          </span>
          <span className="seg fps-seg detail-seg">
            {PIECE_DETAIL.map((d) => (
              <button key={d} className={s.pieceDetail === d ? 'on' : ''} data-detail={d} onClick={() => update({ pieceDetail: d })}>
                {d[0]!.toUpperCase() + d.slice(1)}
              </button>
            ))}
          </span>
        </label>
        <label className="slider-row fps-row">
          <span>
            Frame rate target
            <small>Auto quality keeps the best look that holds this. Lower favours looks over smoothness.</small>
          </span>
          <span className="seg fps-seg">
            {TARGET_FPS.map((f) => (
              <button key={f} className={s.targetFps === f ? 'on' : ''} data-fps={f} onClick={() => update({ targetFps: f })}>
                {f}
              </button>
            ))}
          </span>
        </label>
        <Toggle checked={s.showFps} onChange={(v) => update({ showFps: v })} label="Show frame rate" hint="A small readout in the corner, for tuning the quality level" testId="show-fps" />
        <Toggle checked={s.cinematicCaptures} onChange={(v) => update({ cinematicCaptures: v })} label="Cinematic captures" hint="Cut to a low, close angle when a piece is taken" testId="cinematic" />

        <div className="settings-section">Sound</div>
        <Slider label="Music" value={s.musicVolume} disabled={s.muted} onChange={(v) => update({ musicVolume: v })} />
        <Slider label="Effects" value={s.sfxVolume} disabled={s.muted} onChange={(v) => update({ sfxVolume: v })} />
        <Toggle checked={s.muted} onChange={(v) => update({ muted: v })} label="Mute everything" testId="mute" />

        <div className="settings-section">Play</div>
        <label className="slider-row">
          <span>Animation speed</span>
          <input type="range" min={50} max={200} step={25} value={s.animSpeed * 100} onChange={(e) => update({ animSpeed: Number(e.target.value) / 100 })} />
          <b>{s.animSpeed}x</b>
        </label>
        <Toggle checked={s.instantMoves} onChange={(v) => update({ instantMoves: v })} label="Instant moves" hint="Skip the animations for quick play" />
        <Toggle
          checked={s.followTurn}
          onChange={(v) => update({ followTurn: v })}
          label="Turn to face each player"
          hint="Playing a friend: the camera swings round to whoever's move it is"
          testId="follow-turn"
        />
        <Toggle checked={s.showMoves} onChange={(v) => update({ showMoves: v })} label="Show me how it moves" hint="Right-click or long-press a piece to trace its moves" />
        <Toggle
          checked={s.voiceCommands && speechSupported()}
          onChange={(v) => update({ voiceCommands: v })}
          label="Voice commands"
          hint={speechSupported() ? 'Say “knight to f3”, “e4”, “castle kingside”, “undo” or “hint”' : 'Not supported in this browser (try Chrome or Edge)'}
          testId="voice"
        />

        <div className="settings-section">Keys</div>
        <p className="settings-keys">
          <kbd>Space</kbd> skip the animation · <kbd>Esc</kbd> put the piece down · <kbd>M</kbd> mute · <kbd>1</kbd>–<kbd>4</kbd> camera views · right-click a piece to see how it moves
        </p>

        <div className="settings-actions">
          {screen === 'game' && (
            <button
              onClick={() => {
                close();
                // a game on two devices isn't saved here: going back to the title leaves it
                if (gameStore.getState().mode === 'online' && netStore.getState().room) netStore.getState().leave();
                else showTitle();
              }}
              title={gameStore.getState().mode === 'online' ? 'Leave the game on two devices' : 'Your game is saved; Continue picks it up again'}
            >
              {gameStore.getState().mode === 'online' ? 'Leave game' : 'Title screen'}
            </button>
          )}
          <button className="primary" onClick={close} data-testid="settings-close">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
