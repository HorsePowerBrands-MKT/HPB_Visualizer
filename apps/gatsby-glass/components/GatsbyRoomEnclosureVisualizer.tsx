'use client';

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { Info } from 'lucide-react';
import type {
  RoomEnclosureApplication,
  RoomEnclosureStyle,
  RoomEnclosureFinish,
  RoomEnclosureDoorPlacement,
  RoomEnclosurePlacementMode,
  RoomEnclosureHistoryItem,
  RoomEnclosureMode,
} from '../lib/room-enclosure';
import {
  roomEnclosureApplications,
  roomEnclosureStyles,
  roomEnclosureFinishes,
  ROOM_ENCLOSURE_APPLICATION_ORDER,
  ROOM_ENCLOSURE_STYLE_ORDER,
  ROOM_ENCLOSURE_FINISH_ORDER,
  ROOM_ENCLOSURE_CATALOG_VERSION,
  buildRoomEnclosurePrompt,
  formatRoomEnclosureSummary,
  requiresPlacementPath,
  renderPlacementReferenceImage,
  getCompletedPlacementPaths,
  isPlacementDrawn,
  roomEnclosureDoorPlacements,
  ROOM_ENCLOSURE_DOOR_PLACEMENT_ORDER,
} from '../lib/room-enclosure';
import {
  useRoomEnclosureVisualizerState,
  roomEnclosureGenerateStep,
  roomEnclosureResultStep,
} from '../hooks/useRoomEnclosureVisualizerState';
import { useVisualizerSession } from '../hooks/useVisualizerSession';
import { validateUploadedPhoto } from '../lib/uploadValidation';
import { runGenerationPipeline, GenerationRateLimitedError } from '../lib/generationPipeline';
import { Card, CardContent } from './ui/Card';
import { ContactFormModal } from './ContactFormModal';
import { LeadCapturePopup } from './LeadCapturePopup';
import { VisualizerChrome } from './VisualizerChrome';
import { GeneratingOverlay } from './GeneratingOverlay';
import { pastItemToLeadConfigs, type PastVisualizationItem } from './PastVisualizations';
import { ModeSelectionStep } from './wizard/ModeSelectionStep';
import { PhotoUploadStep } from './wizard/PhotoUploadStep';
import { ProgressIndicator } from './wizard/ProgressIndicator';
import { ResultStep, type ResultDescription, type ResultHistoryItem } from './wizard/ResultStep';
import {
  RoomEnclosureStyleStep,
  RoomEnclosureFinishSwatch,
} from './wizard/room-enclosure/RoomEnclosureStyleStep';
import { PlacementLineOverlay } from './wizard/room-enclosure/PlacementLineOverlay';

interface GatsbyRoomEnclosureVisualizerProps {
  /** Return to the product chooser. */
  onChangeProduct?: () => void;
}

/** Pill row used in the result step's Change Options panel. */
const PillRow: React.FC<{
  label: string;
  options: { value: string; label: string; icon?: React.ReactNode }[];
  value: string;
  onChange: (value: string) => void;
}> = ({ label, options, value, onChange }) => (
  <div className="flex items-start gap-3">
    <span className="text-[11px] text-gray-500 uppercase tracking-wider w-24 flex-shrink-0 pt-1.5">{label}</span>
    <div className="flex flex-wrap gap-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          className={`inline-flex items-center gap-1.5 px-2 h-7 text-[11px] font-medium transition-all duration-200 ${
            value === opt.value
              ? 'bg-brand-gold/20 text-brand-gold border border-brand-gold/40'
              : 'text-gray-500 hover:text-gray-300 border border-transparent'
          }`}
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  </div>
);

/** Sentinel pill value meaning "take this from the inspiration photo". */
const FROM_PHOTO = '__from_photo__';

const SPACE_PHOTO_HINT =
  'Take a clear photo of the wine room, under-stair space, office, or room you want to enclose';

const PLACEMENT_HINT =
  'Tap two corners across each opening (doorway side). Drag works for one wall. Up to two separate openings.';
const PLACEMENT_FOOTPRINT_HINT =
  'Outline the room on the floor: tap corners for each glass wall (L or U shapes), or drag the first wall';

/** "We detected ___ in your photo." Spelled out per room type so the article reads right. */
const DETECTED_ROOM_PHRASE: Record<RoomEnclosureApplication, string> = {
  wine_room: 'a wine room',
  under_stair: 'an under-stair nook',
  home_office: 'a home office',
  dining_room: 'a dining room',
  other_room: 'a room you can enclose',
};

/**
 * Room Enclosure Module wizard. Collects a design mode, the space photo
 * (plus an inspiration photo on the Match Inspiration path), Room Type
 * (auto-detected) and — on the Design Your Own path — Enclosure Style and
 * Finish. The hidden prompt is assembled from those selections only; no
 * technical installation details are ever asked of the consumer.
 */
export const GatsbyRoomEnclosureVisualizer: React.FC<GatsbyRoomEnclosureVisualizerProps> = ({
  onChangeProduct,
}) => {
  const {
    form,
    imageFile,
    inspirationFile,
    previewUrl,
    inspirationPreviewUrl,
    resultUrl,
    resultStorageUrl,
    history,
    loading,
    validating,
    error,
    showResult,
    currentStep,
    maxStepReached,
    uploadConsent,
    marketingConsent,
    sessionId,
    payload,
    promptInput,
    updateFormField,
    setImageFile,
    setInspirationFile,
    setPreviewUrl,
    setInspirationPreviewUrl,
    setResultUrl,
    setResultStorageUrl,
    addHistoryItem,
    selectHistoryItem,
    setLoading,
    setValidating,
    setError,
    setShowResult,
    setUploadConsent,
    setMarketingConsent,
    createHistoryLabel,
    goToNextStep,
    goToPreviousStep,
    goToStep,
    canProceedToNextStep,
    getTotalSteps,
    getStepLabels,
    resetAll,
  } = useRoomEnclosureVisualizerState();

  // Visitor session shared with the other modules.
  const {
    userFingerprint,
    usageCount,
    setUsageCount,
    usageLimit,
    setUsageLimit,
    isRateLimited,
    authUser,
    isUnlimitedTeamMember,
    isCandidateUser,
    pastVisualizations,
    refreshPastVisualizations,
    teamUtm,
    handleLogout,
  } = useVisualizerSession();

  // Cleanup preview URLs to prevent memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (inspirationPreviewUrl) URL.revokeObjectURL(inspirationPreviewUrl);
    };
  }, [previewUrl, inspirationPreviewUrl]);

  const [contactModalOpen, setContactModalOpen] = useState<boolean>(false);
  const [contactModalMode, setContactModalMode] = useState<'save' | 'quote'>('save');
  const [pastVizModalItem, setPastVizModalItem] = useState<PastVisualizationItem | null>(null);

  // Blocking lead-capture popup that fires once after the 5th generation in
  // a session (same rule as the shower and railing flows).
  const [leadPopupOpen, setLeadPopupOpen] = useState<boolean>(false);
  const [popHandled, setPopHandled] = useState<boolean>(false);

  const [generationIndex, setGenerationIndex] = useState(0);
  const [submissionId, setSubmissionId] = useState<string | null>(null);

  // --- Upload + validation ------------------------------------------------

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'target' | 'inspiration'
  ) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;

    setError(null);

    const outcome = await validateUploadedPhoto(file, {
      product: 'room_enclosure',
      onBusy: () => setValidating(type),
    });

    if (!outcome.ok) {
      setError(outcome.message);
      e.target.value = '';
      setValidating(null);
      return;
    }

    const { file: fileForFlow, result } = outcome;

    if (type === 'target') {
      setImageFile(fileForFlow);
      setPreviewUrl(URL.createObjectURL(fileForFlow));
      setResultUrl(null);
      setResultStorageUrl(null);
      setShowResult(false);
      // A placement path belongs to one photo; a new photo starts clean.
      updateFormField('placement_openings', []);
      updateFormField('placement_path', null);
      updateFormField('placement_draft_point', null);
      updateFormField('placement_skip_tap', false);
      // Hidden image interpretation that feeds the backend placement rules.
      // Never shown to the consumer; the Room Type selection still wins.
      updateFormField(
        'existing_condition',
        (result.existingCondition as RoomEnclosureHistoryItem['payload']['existing_condition']) ?? 'none'
      );
      // The validator also identifies the room type (wine room / under-stair
      // / office / other) so the consumer never has to answer "what is this
      // room for?". Fall back to the generic room when it can't tell; the
      // banner under the photo lets them correct it either way.
      const detected = result.detectedApplication;
      const isKnown =
        !!detected && (ROOM_ENCLOSURE_APPLICATION_ORDER as string[]).includes(detected);
      updateFormField('application', isKnown ? (detected as RoomEnclosureApplication) : 'other_room');
      updateFormField('application_detected', isKnown);
      // No auto-advance: user must check the upload consent checkbox before proceeding
    } else {
      setInspirationFile(fileForFlow);
      setInspirationPreviewUrl(URL.createObjectURL(fileForFlow));
    }

    setValidating(null);
  };

  const removeSpacePhoto = () => {
    setImageFile(null);
    setPreviewUrl(null);
    setError(null);
    setUploadConsent(false);
    setMarketingConsent(false);
    updateFormField('placement_openings', []);
    updateFormField('placement_path', null);
    updateFormField('placement_draft_point', null);
    updateFormField('placement_skip_tap', false);
  };

  // --- Generate -----------------------------------------------------------

  const onGenerate = useCallback(async () => {
    if (leadPopupOpen) return;
    if (!imageFile) {
      setError('Please upload a photo of your space first.');
      return;
    }
    if (form.mode === 'inspiration' && !inspirationFile) {
      setError('Please upload an inspiration photo.');
      return;
    }
    if (!payload || !promptInput) {
      setError('Please finish your selections first.');
      return;
    }

    setLoading(true);
    setError(null);
    setShowResult(false);

    try {
      const prompt = buildRoomEnclosurePrompt(promptInput);
      const nextGenIndex = generationIndex + 1;
      const currentPayload = payload;

      // The drawn floor path travels as a marked-up copy of the photo, so
      // the model sees where each glass wall stands without the mark ever
      // touching the canvas it edits.
      const drawnPaths = getCompletedPlacementPaths(form);
      const placementImage =
        drawnPaths.length > 0 ? await renderPlacementReferenceImage(imageFile, drawnPaths) : undefined;

      await runGenerationPipeline({
        product: 'room_enclosure',
        imageFile,
        inspirationFile: form.mode === 'inspiration' ? inspirationFile : null,
        prompt,
        sessionId,
        generationIndex: nextGenIndex,
        userFingerprint,
        marketingConsent,
        submissionId,
        teamUtm,
        generateExtras: placementImage ? { placementImage } : undefined,
        onSubmissionCreated: setSubmissionId,
        submissionMetadata: {
          product: 'room_enclosure',
          mode: currentPayload.mode,
          application: currentPayload.application,
          enclosureStyle: currentPayload.style,
          finish: currentPayload.finish,
        },
        saveRecord: {
          mode: currentPayload.mode,
          // Mirrors the finish into the legacy column so existing admin
          // views and emails still show a finish for enclosure rows.
          hardwareFinish: currentPayload.finish,
          productConfig: {
            mode: currentPayload.mode,
            application: currentPayload.application,
            style: currentPayload.style,
            finish: currentPayload.finish,
            existing_condition: currentPayload.existing_condition,
            // 'drawn' | 'inferred' only; the corner coordinates are never stored.
            placement: currentPayload.placement,
            door_placement: currentPayload.door_placement,
            placement_mode: currentPayload.placement_mode,
            ...(currentPayload.placement_opening_count
              ? { placement_opening_count: currentPayload.placement_opening_count }
              : {}),
            catalog_version: currentPayload.catalog_version,
          },
        },
        onGenerated: (outcome) => {
          const newHistoryItem: RoomEnclosureHistoryItem = {
            id: uuidv4(),
            timestamp: Date.now(),
            imageUrl: outcome.image,
            storageUrl: outcome.watermarkedUrl,
            label: createHistoryLabel(currentPayload),
            payload: currentPayload,
          };

          if (typeof outcome.usageCount === 'number') setUsageCount(outcome.usageCount);
          if (typeof outcome.limit === 'number' && isCandidateUser) setUsageLimit(outcome.limit);
          setGenerationIndex(nextGenIndex);
          setResultUrl(outcome.image);
          setResultStorageUrl(outcome.watermarkedUrl);
          addHistoryItem(newHistoryItem);
          setShowResult(true);

          if (nextGenIndex === 5 && !popHandled && !isCandidateUser) {
            setLeadPopupOpen(true);
          }
        },
      });

      refreshPastVisualizations();
      goToNextStep();
    } catch (err) {
      if (err instanceof GenerationRateLimitedError) {
        setUsageCount(err.usageCount ?? usageLimit);
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else if (typeof err === 'string') {
        setError(err);
      } else {
        setError('An unexpected error occurred.');
      }
    } finally {
      setLoading(false);
    }
  }, [
    leadPopupOpen,
    imageFile,
    inspirationFile,
    form,
    payload,
    promptInput,
    generationIndex,
    sessionId,
    userFingerprint,
    marketingConsent,
    submissionId,
    teamUtm,
    isCandidateUser,
    popHandled,
    usageLimit,
    setLoading,
    setError,
    setShowResult,
    setResultUrl,
    setResultStorageUrl,
    addHistoryItem,
    createHistoryLabel,
    setUsageCount,
    setUsageLimit,
    refreshPastVisualizations,
    goToNextStep,
  ]);

  // --- Result step helpers ------------------------------------------------

  const resultDescription = useMemo<ResultDescription | undefined>(() => {
    if (!form.application) return undefined;
    const app = roomEnclosureApplications[form.application];
    const style = form.style ? roomEnclosureStyles[form.style] : null;
    const fin = form.finish ? roomEnclosureFinishes[form.finish] : null;

    const features: string[] = [`${app.name} enclosure`];
    if (style) features.push(`${style.name} glass walls and door`);
    if (fin) features.push(`${fin.name} hardware`);
    if (form.mode === 'inspiration') features.push('Style matched from your inspiration photo');

    const summary =
      form.mode === 'inspiration'
        ? `A full-height glass enclosure for your ${app.name.toLowerCase()}, styled after your inspiration photo and fitted to your space.`
        : `A ${style ? `${style.name.toLowerCase()} ` : ''}full-height glass enclosure for your ${app.name.toLowerCase()}${
            fin ? ` with ${fin.name.toLowerCase()} hardware` : ''
          }. Clear sightlines, a swinging glass door, and a design tailored to your space.`;

    return {
      title: form.mode === 'inspiration' ? 'Inspiration-Based Enclosure' : 'Your Custom Configuration',
      features,
      summary,
    };
  }, [form.application, form.style, form.finish, form.mode]);

  const isInspiration = form.mode === 'inspiration';
  const fromPhotoOption = { value: FROM_PHOTO, label: 'Match photo' };

  const applicationPills = ROOM_ENCLOSURE_APPLICATION_ORDER.map((id) => ({
    value: id,
    label: roomEnclosureApplications[id].name,
  }));

  const changeOptionsPanel = (
    <div className="space-y-3">
      <PillRow
        label="Room Type"
        options={applicationPills}
        value={form.application ?? ''}
        onChange={(v) => updateFormField('application', v as RoomEnclosureApplication)}
      />
      <PillRow
        label="Style"
        options={[
          ...(isInspiration ? [fromPhotoOption] : []),
          ...ROOM_ENCLOSURE_STYLE_ORDER.map((id) => ({ value: id, label: roomEnclosureStyles[id].name })),
        ]}
        value={form.style ?? (isInspiration ? FROM_PHOTO : '')}
        onChange={(v) => updateFormField('style', v === FROM_PHOTO ? null : (v as RoomEnclosureStyle))}
      />
      <PillRow
        label="Door"
        options={[
          ...(isInspiration ? [fromPhotoOption] : []),
          ...ROOM_ENCLOSURE_DOOR_PLACEMENT_ORDER.map((id) => ({
            value: id,
            label: roomEnclosureDoorPlacements[id].name,
          })),
        ]}
        value={form.door_placement ?? (isInspiration ? FROM_PHOTO : '')}
        onChange={(v) =>
          updateFormField('door_placement', v === FROM_PHOTO ? null : (v as RoomEnclosureDoorPlacement))
        }
      />
      <PillRow
        label="Finish"
        options={[
          ...(isInspiration ? [fromPhotoOption] : []),
          ...ROOM_ENCLOSURE_FINISH_ORDER.map((id) => ({
            value: id,
            label: roomEnclosureFinishes[id].name,
            icon: <RoomEnclosureFinishSwatch finish={id} className="w-3.5 h-3.5" />,
          })),
        ]}
        value={form.finish ?? (isInspiration ? FROM_PHOTO : '')}
        onChange={(v) => updateFormField('finish', v === FROM_PHOTO ? null : (v as RoomEnclosureFinish))}
      />
    </div>
  );

  // Draw-on-photo layer: tapped corners mark the floor path the glass walls stand on.
  const placementOverlay = previewUrl ? (
    <PlacementLineOverlay
      previewUrl={previewUrl}
      mode={form.placement_mode}
      openings={form.placement_openings}
      footprintPath={form.placement_path}
      draftPoint={form.placement_draft_point}
      onDraftPointChange={(point) => {
        updateFormField('placement_skip_tap', false);
        updateFormField('placement_draft_point', point);
      }}
      onOpeningsChange={(next) => {
        updateFormField('placement_skip_tap', false);
        updateFormField('placement_openings', next);
      }}
      onFootprintPathChange={(path) => {
        updateFormField('placement_skip_tap', false);
        updateFormField('placement_path', path);
      }}
      hint={form.placement_mode === 'room_footprint' ? PLACEMENT_FOOTPRINT_HINT : PLACEMENT_HINT}
    />
  ) : null;

  // Shown under the uploaded photo: what we detected, whether a placement
  // path is needed, and a way to change the room type.
  const placementMandatory = requiresPlacementPath(form.existing_condition, false);
  const drawn = isPlacementDrawn(form);
  const placementText = form.placement_skip_tap
    ? 'Using automatic placement from the opening in your photo.'
    : drawn
      ? form.placement_mode === 'room_footprint'
        ? 'The glass will follow the room outline you drew. Use Undo or Clear to adjust.'
        : `The glass will stand on the ${form.placement_openings.length} opening span${form.placement_openings.length === 1 ? '' : 's'} you marked. Add up to two openings with two taps each.`
      : placementMandatory
        ? "We couldn't anchor the glass to a single opening — tap two corners across each doorway you want glass on (optional: outline the full room on open floor)."
        : 'Want the glass somewhere specific? Tap two corners across each opening, or use automatic placement below.';
  const applicationBanner =
    previewUrl && form.application ? (
      <div className="mt-4 p-4 bg-brand-gold/10 border border-brand-gold/30 space-y-3 animate-in fade-in">
        <div className="flex items-start gap-3 text-brand-gold text-sm">
          <Info className="h-5 w-5 flex-shrink-0 mt-0.5" />
          <span>
            {form.application_detected
              ? `We detected ${DETECTED_ROOM_PHRASE[form.application]} in your photo.`
              : `We couldn't tell exactly what this space is for, so we'll treat it as a general room.`}{' '}
            {placementText} Not the right room type? Pick a different one below.
          </span>
        </div>
        <PillRow
          label="Room Type"
          options={applicationPills}
          value={form.application}
          onChange={(v) => updateFormField('application', v as RoomEnclosureApplication)}
        />
        {form.existing_condition === 'open_floor' && !form.placement_skip_tap && (
          <button
            type="button"
            className="text-xs text-brand-gold/90 underline underline-offset-2 hover:text-brand-gold"
            onClick={() => {
              const next: RoomEnclosurePlacementMode =
                form.placement_mode === 'opening_span' ? 'room_footprint' : 'opening_span';
              updateFormField('placement_mode', next);
              updateFormField('placement_openings', []);
              updateFormField('placement_path', null);
              updateFormField('placement_draft_point', null);
            }}
          >
            {form.placement_mode === 'opening_span'
              ? 'Outline full room on the floor (L or U)'
              : 'Switch to separate opening spans (two taps each)'}
          </button>
        )}
        {form.existing_condition !== null && !form.placement_skip_tap && (
          <button
            type="button"
            className="inline-flex items-center px-3 py-1.5 text-xs font-medium border border-white/30 text-white/90 hover:border-brand-gold/60"
            onClick={() => {
              updateFormField('placement_skip_tap', true);
              updateFormField('placement_openings', []);
              updateFormField('placement_path', null);
              updateFormField('placement_draft_point', null);
            }}
          >
            Use automatic placement
          </button>
        )}
      </div>
    ) : null;

  const renderResultStep = () => (
    <ResultStep
      loading={loading}
      resultUrl={resultUrl}
      previewUrl={previewUrl}
      showResult={showResult}
      error={error}
      history={history}
      title="Your Custom Enclosure Design"
      subtitle="See how your glass room enclosure will look"
      description={resultDescription}
      changeOptionsPanel={changeOptionsPanel}
      sessionId={sessionId}
      team={teamUtm}
      onToggleView={() => setShowResult(!showResult)}
      onSelectHistory={(item: ResultHistoryItem) => {
        const match = history.find((h) => h.id === item.id);
        if (match) selectHistoryItem(match, false);
      }}
      onSave={() => {
        setContactModalMode('save');
        setContactModalOpen(true);
      }}
      onRequestQuote={() => {
        setContactModalMode('quote');
        setContactModalOpen(true);
      }}
      onTryAgain={() => {
        resetAll();
        goToStep(1);
      }}
      onRegenerate={onGenerate}
      isTeamMember={isUnlimitedTeamMember}
      usageCount={usageCount}
      usageLimit={usageLimit}
      hideContactActions={isCandidateUser}
    />
  );

  // --- Steps --------------------------------------------------------------

  const renderCurrentStep = () => {
    switch (currentStep) {
      case 1:
        return (
          <ModeSelectionStep
            mode={form.mode}
            onModeSelect={(mode: RoomEnclosureMode) => {
              updateFormField('mode', mode);
              updateFormField('placement_draft_point', null);
            }}
            onNext={goToNextStep}
            subtitle="How would you like to design your glass room enclosure?"
            configureDescription="Pick a framed, frameless or grid enclosure and your hardware finish"
            inspirationDescription="Upload a photo of a glass room or wine enclosure you love and we'll match the style to your space"
          />
        );

      case 2:
        if (form.mode === 'configure') {
          return (
            <PhotoUploadStep
              type="space"
              description={SPACE_PHOTO_HINT}
              file={imageFile}
              previewUrl={previewUrl}
              validating={validating === 'target'}
              onFileChange={(e) => handleFileChange(e, 'target')}
              onRemove={removeSpacePhoto}
              error={error}
              uploadConsent={uploadConsent}
              marketingConsent={marketingConsent}
              onUploadConsentChange={setUploadConsent}
              onMarketingConsentChange={setMarketingConsent}
              footer={applicationBanner}
              previewOverlay={placementOverlay}
            />
          );
        }
        return (
          <PhotoUploadStep
            type="both"
            title="Upload Your Photos"
            description="Upload your space and the glass enclosure style you want to match"
            primaryLabel="Your Space"
            primaryHint={SPACE_PHOTO_HINT}
            inspirationLabel="Inspiration Photo"
            inspirationHint="Upload a photo of the glass room or wine enclosure style you love"
            file={imageFile}
            previewUrl={previewUrl}
            validating={validating === 'target'}
            onFileChange={(e) => handleFileChange(e, 'target')}
            onRemove={removeSpacePhoto}
            inspirationFile={inspirationFile}
            inspirationPreviewUrl={inspirationPreviewUrl}
            inspirationValidating={validating === 'inspiration'}
            onInspirationFileChange={(e) => handleFileChange(e, 'inspiration')}
            onInspirationRemove={() => {
              setInspirationFile(null);
              setInspirationPreviewUrl(null);
              setError(null);
            }}
            error={error}
            uploadConsent={uploadConsent}
            marketingConsent={marketingConsent}
            onUploadConsentChange={setUploadConsent}
            onMarketingConsentChange={setMarketingConsent}
            footer={applicationBanner}
            previewOverlay={placementOverlay}
          />
        );

      case 3:
        if (form.mode === 'configure') {
          return (
            <RoomEnclosureStyleStep
              style={form.style}
              finish={form.finish}
              doorPlacement={form.door_placement}
              onStyleChange={(v) => updateFormField('style', v)}
              onFinishChange={(v) => updateFormField('finish', v)}
              onDoorPlacementChange={(v) => updateFormField('door_placement', v)}
            />
          );
        }
        return renderResultStep();

      case 4:
        return form.mode === 'configure' ? renderResultStep() : null;

      default:
        return null;
    }
  };

  const canGenerate = isUnlimitedTeamMember || !isRateLimited;
  const showGenerateButton =
    currentStep === roomEnclosureGenerateStep(form.mode) && canGenerate && !leadPopupOpen;
  const isResultStep = currentStep === roomEnclosureResultStep(form.mode);

  // Lead payload for the contact form / popup. `productConfig` mirrors the
  // product_config saved with each generation so the lead row and the
  // visualization rows agree.
  const leadConfigs = {
    product: 'room_enclosure' as const,
    productSummary: formatRoomEnclosureSummary(form),
    productConfig: {
      mode: form.mode,
      application: form.application,
      style: form.style,
      finish: form.finish,
      existing_condition: form.existing_condition,
      door_placement: form.door_placement,
      placement: form.placement_skip_tap || !isPlacementDrawn(form) ? 'inferred' : 'drawn',
      placement_mode: form.placement_mode,
      catalog_version: ROOM_ENCLOSURE_CATALOG_VERSION,
    },
    mode: form.mode,
    session_id: sessionId,
  };

  return (
    <div className="mx-auto">
      <GeneratingOverlay visible={loading} variant="room_enclosure" />

      <VisualizerChrome
        onChangeProduct={onChangeProduct}
        authUser={authUser}
        isCandidateUser={isCandidateUser}
        usageCount={usageCount}
        usageLimit={usageLimit}
        isRateLimited={isRateLimited}
        onLogout={handleLogout}
        pastVisualizations={pastVisualizations}
        onPastSave={(item) => {
          setPastVizModalItem(item);
          setContactModalMode('save');
          setContactModalOpen(true);
        }}
        onPastRequestQuote={(item) => {
          setPastVizModalItem(item);
          setContactModalMode('quote');
          setContactModalOpen(true);
        }}
      />

      <Card className="shadow-none bg-brand-brown border-0">
        <CardContent className="p-0">{renderCurrentStep()}</CardContent>
      </Card>

      <ProgressIndicator
        currentStep={currentStep}
        totalSteps={getTotalSteps()}
        maxStepReached={maxStepReached}
        onStepClick={goToStep}
        mode={form.mode}
        stepLabels={getStepLabels()}
        canProceed={canProceedToNextStep()}
        loading={loading}
        onNext={goToNextStep}
        onPrevious={goToPreviousStep}
        onGenerate={onGenerate}
        showGenerateButton={showGenerateButton}
        isResultStep={isResultStep}
        isTeamMember={isUnlimitedTeamMember}
        usageCount={usageCount}
        usageLimit={usageLimit}
      />

      {!isCandidateUser && (pastVizModalItem || (resultUrl && imageFile)) && (
        <ContactFormModal
          isOpen={contactModalOpen}
          onClose={() => {
            setContactModalOpen(false);
            setPastVizModalItem(null);
          }}
          visualizationData={
            pastVizModalItem
              ? {
                  resultUrl: pastVizModalItem.visualization_image_url || '',
                  uploadedImage: pastVizModalItem.original_image_url || '',
                  configs: pastItemToLeadConfigs(pastVizModalItem),
                }
              : {
                  // Prefer the storage URL so the server can match the hero
                  // against the saved history (the data URL never matches).
                  resultUrl: resultStorageUrl || resultUrl || '',
                  uploadedImage: previewUrl || '',
                  configs: leadConfigs,
                }
          }
          mode={contactModalMode}
          userFingerprint={userFingerprint ?? undefined}
        />
      )}

      <LeadCapturePopup
        isOpen={leadPopupOpen}
        defaultProduct="room_enclosure"
        productSummary={leadConfigs.productSummary}
        productConfig={leadConfigs.productConfig}
        sessionId={sessionId}
        onSubmitted={() => {
          setLeadPopupOpen(false);
          setPopHandled(true);
        }}
        onDismissed={() => {
          setLeadPopupOpen(false);
          setPopHandled(true);
        }}
      />
    </div>
  );
};
