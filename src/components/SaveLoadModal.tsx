import React, { useState } from 'react';
import { Cloud, CloudOff, Download, Edit3, HardDrive, Save, Trash2, Upload, X } from 'lucide-react';
import { useSaveSlots } from '../hooks/useSaveSlots';
import { useAuth } from '../contexts/AuthContext';
import { deleteCloudSaveMeta, isQuotaError, renameCloudSave } from '../firebase';
import { useI18n } from '../i18n/translations';
import {
  deleteSaveSlot,
  exportSaveAsJson,
  loadMergedSaveSlot,
  parseImportedSaveJson,
  renameSaveSlot,
  saveGameToSlot,
  syncCheckpoint,
  syncLocalSlot,
} from '../storage/saveManager';
import { GameState, SaveSlotMeta } from '../types/game';

interface SaveLoadModalProps {
  state: GameState;
  onLoadState: (loaded: GameState) => void;
  onNotify: (type: 'info' | 'success' | 'error', msg: string) => void;
  onClose: () => void;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  state,
  onLoadState,
  onNotify,
  onClose,
}) => {
  const { t } = useI18n();
  const { user } = useAuth();
  const { slots, refresh, unavailable } = useSaveSlots(user);
  const [newName, setNewName] = useState<string>(state.saveName || 'Sector Alpha');
  const [pendingOverwriteId, setPendingOverwriteId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [isSavingNew, setIsSavingNew] = useState(false);

  const handleSaveNew = async () => {
    const cleanName =
      newName.trim().slice(0, 80) || `Sector ${new Date().toLocaleTimeString()}`;
    const id = `manual_${Date.now()}`;
    setIsSavingNew(true);
    setError(null);
    try {
      const { meta, snapshot } = await saveGameToSlot(state, id, cleanName, false, user?.uid);
      if (user && user.emailVerified) {
        try {
          await syncCheckpoint(user, { meta, snapshot });
          onNotify('success', `${t('savedLocallyAndCloud')}: "${cleanName}"`);
        } catch (cloudErr) {
          const msg = isQuotaError(cloudErr)
            ? t('cloudSyncQuotaWarning')
            : t('cloudSyncFailedWarning');
          setError(`${t('savedLocallyCloudFailedPrefix')} ${msg}`);
          onNotify('error', `${t('savedLocallyCloudFailedPrefix')} ${msg}`);
        }
      } else {
        onNotify('success', `${t('savedLocallyOnlyAlert')}: "${cleanName}"`);
      }
      await refresh();
    } catch {
      setError('Failed to save world.');
    } finally {
      setIsSavingNew(false);
    }
  };

  const handleOverwrite = async (slot: SaveSlotMeta) => {
    setBusySlotId(slot.id);
    setError(null);
    try {
      const { meta, snapshot } = await saveGameToSlot(state, slot.id, slot.name, slot.isAutoSave, user?.uid);
      setPendingOverwriteId(null);
      if (user && user.emailVerified) {
        try {
          await syncCheckpoint(user, { meta, snapshot });
          onNotify('success', `${t('savedLocallyAndCloud')}: "${slot.name}"`);
        } catch (cloudErr) {
          const msg = isQuotaError(cloudErr)
            ? t('cloudSyncQuotaWarning')
            : t('cloudSyncFailedWarning');
          setError(`${t('savedLocallyCloudFailedPrefix')} ${msg}`);
          onNotify('error', `${t('savedLocallyCloudFailedPrefix')} ${msg}`);
        }
      } else {
        onNotify('success', `${t('savedLocallyOnlyAlert')}: "${slot.name}"`);
      }
      await refresh();
    } catch {
      setError('Failed to overwrite save slot.');
    } finally {
      setBusySlotId(null);
    }
  };

  const handleSync = async (slot: SaveSlotMeta) => {
    if (!user) return;
    setBusySlotId(slot.id);
    setError(null);
    try {
      await syncLocalSlot(user, slot.id);
      onNotify('success', `${t('savedLocallyAndCloud')}: "${slot.name}"`);
      await refresh();
    } catch (err) {
      setError(isQuotaError(err) ? t('cloudSyncQuotaWarning') : t('cloudSyncFailedWarning'));
    } finally {
      setBusySlotId(null);
    }
  };

  const handleLoad = async (slot: SaveSlotMeta) => {
    setBusySlotId(slot.id);
    setError(null);
    try {
      const loaded = await loadMergedSaveSlot(user, slot);
      onLoadState(loaded);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save file failed validation.');
    } finally {
      setBusySlotId(null);
    }
  };

  const handleDelete = async (slotId: string) => {
    setBusySlotId(slotId);
    setError(null);
    try {
      await deleteSaveSlot(slotId);
      if (user && user.emailVerified) {
        await deleteCloudSaveMeta(user, slotId);
      }
      await refresh();
    } catch {
      setError('Failed to delete save from cloud storage.');
    } finally {
      setBusySlotId(null);
    }
  };

  const handleRenameSubmit = async (slotId: string) => {
    const clean = renameText.trim().slice(0, 80);
    if (clean) {
      try {
        await renameSaveSlot(slotId, clean).catch(() => {});
        if (user && user.emailVerified) {
          await renameCloudSave(user, slotId, clean);
        }
      } catch {
        setError('Renamed locally, but failed to rename cloud save.');
      }
    }
    setRenamingId(null);
    await refresh();
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = parseImportedSaveJson(raw);
      onLoadState(parsed);
      onNotify('success', `Imported save "${parsed.saveName}"`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON save file.');
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-base/85 flex items-center justify-center p-4">
      <div className="bg-panel border-2 border-line rounded-lg w-full max-w-3xl max-h-[86vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-line menu-rail-metal flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Save className="w-4 h-4 text-signal" />
            <div>
              <h2 className="font-stencil text-sm font-bold uppercase tracking-wider text-signal">
                {t('saveModalTitle')}
              </h2>
              <p className="text-[11px] text-mist">
                IndexedDB · Seed:{' '}
                <span className="font-mono-num text-ice">{state.seed}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-raised text-mist hover:text-ice cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {(error || unavailable) && (
            <div className="p-3 rounded-lg bg-deck border border-failure text-xs text-ice">
              {error || t('cloudListUnavailable')}
            </div>
          )}

          <div className="bg-deck border border-line rounded-lg p-4 space-y-3">
            <div className="text-xs font-medium text-mist">{t('createSaveSnapshot')}</div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="flex-1 min-w-[180px] bg-base border border-line rounded-lg px-3 py-1.5 text-xs text-ice focus:outline-none focus:border-signal"
                placeholder={t('saveSlotPlaceholder')}
              />
              <button
                onClick={handleSaveNew}
                disabled={isSavingNew}
                className="px-3.5 py-1.5 rounded-lg bg-signal hover:bg-signal text-ink text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingNew ? t('syncingCloud') : t('saveSlot')}
              </button>
              <button
                onClick={() => exportSaveAsJson(state)}
                className="px-3 py-1.5 rounded-lg bg-raised hover:bg-hovered border border-line text-xs text-ice flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-signal" />
                {t('exportJson')}
              </button>
              <label className="px-3 py-1.5 rounded-lg bg-raised hover:bg-hovered border border-line text-xs text-ice flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-signal" />
                {t('importJson')}
                <input type="file" accept=".json" onChange={handleImport} className="hidden" />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            {slots.length === 0 ? (
              <p className="text-xs text-dim py-4">{t('noSavedSlots')}</p>
            ) : (
              slots.map((slot) => (
                <div
                  key={slot.id}
                  className="bg-deck border border-line rounded-lg p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    {renamingId === slot.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          className="bg-base border border-signal rounded-lg px-2 py-1 text-xs text-ice"
                        />
                        <button
                          onClick={() => handleRenameSubmit(slot.id)}
                          className="px-2 py-1 rounded-lg bg-signal text-ink text-xs font-bold cursor-pointer"
                        >
                          {t('save')}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs font-medium text-ice">
                        <span>
                          {slot.name} {slot.isAutoSave ? '(Auto-Save)' : ''}
                        </span>
                        {slot.hasFullSync && (slot.syncSource === 'cloud' || slot.syncSource === 'synced') ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-success">
                            <Cloud className="w-3 h-3" />
                            {t('cloudSyncBadge')}
                          </span>
                        ) : slot.syncSource === 'incomplete' ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-signal">
                            <CloudOff className="w-3 h-3" />
                            {t('incompleteCloudBadge')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono-num text-dim">
                            <HardDrive className="w-3 h-3" />
                            {t('localOnlyBadge')}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="text-[11px] font-mono-num text-mist mt-0.5">
                      {slot.mode} · Seed {slot.seed} · {t('eraPrefix')} {slot.era} · Pop{' '}
                      {slot.population} · ${slot.money.toLocaleString()} ·{' '}
                      {new Date(slot.updatedAt).toLocaleString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {pendingOverwriteId === slot.id ? (
                      <>
                        <button
                          onClick={() => handleOverwrite(slot)}
                          disabled={busySlotId === slot.id}
                          className="px-2.5 py-1 rounded-lg bg-signal text-ink text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          {busySlotId === slot.id ? t('syncingCloud') : t('confirmOverwrite')}
                        </button>
                        <button
                          onClick={() => setPendingOverwriteId(null)}
                          className="px-2 py-1 rounded-lg bg-raised text-xs text-ice cursor-pointer"
                        >
                          {t('cancel')}
                        </button>
                      </>
                    ) : (
                      <>
                        {user?.emailVerified && slot.ownerId === user.uid && slot.syncSource === 'local' && (
                          <button
                            onClick={() => handleSync(slot)}
                            disabled={busySlotId === slot.id}
                            className="px-2 py-1.5 bg-raised text-signal text-xs cursor-pointer disabled:opacity-60"
                          >
                            {t('syncSave')}
                          </button>
                        )}
                        <button
                          onClick={() => setPendingOverwriteId(slot.id)}
                          disabled={busySlotId === slot.id}
                          className="px-2.5 py-1.5 rounded-lg bg-raised hover:bg-hovered border border-line text-xs text-ice cursor-pointer disabled:opacity-60"
                        >
                          {t('overwrite')}
                        </button>
                        <button
                          onClick={() => handleLoad(slot)}
                          disabled={busySlotId === slot.id || slot.syncSource === 'incomplete'}
                          className="px-3 py-1.5 rounded-lg bg-signal hover:bg-signal text-ink text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {busySlotId === slot.id ? t('loadingCloud') : t('load')}
                        </button>
                        <button
                          onClick={() => {
                            setRenamingId(slot.id);
                            setRenameText(slot.name);
                          }}
                          className="p-1.5 rounded-lg bg-raised hover:bg-hovered text-mist cursor-pointer"
                          title="Rename save"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(slot.id)}
                          disabled={busySlotId === slot.id}
                          className="p-1.5 rounded-lg bg-base hover:bg-failure hover:text-base border border-failure/60 text-failure cursor-pointer disabled:opacity-60"
                          title={t('delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
