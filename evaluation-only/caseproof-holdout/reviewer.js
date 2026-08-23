(function runCaseProofHoldoutReviewer() {
  "use strict";

  const registry = globalThis.CASEPROOF_HOLDOUT_REVIEW_REGISTRY;
  const core = globalThis.CaseProofHoldoutReviewerCore;
  const assets = core.registryAssets(registry);
  const decisions = Array(assets.length).fill(null);
  let currentIndex = 0;
  let currentImageLoaded = false;
  let receiptCreated = false;

  const element = (id) => document.getElementById(id);
  const reviewPanel = element("review-panel");
  const completionPanel = element("completion-panel");
  const reviewImage = element("review-image");
  const imageState = element("image-state");
  const acceptButton = element("accept-button");
  const replaceButton = element("replace-button");
  const backButton = element("back-button");
  const receiptButton = element("receipt-button");
  const attestation = element("attestation");

  function updateSummary() {
    const status = core.reviewStatus(decisions, assets.length);
    element("progress-count").textContent = `${status.accepted + status.replacement} / ${assets.length}`;
    element("accepted-count").textContent = String(status.accepted);
    element("replacement-count").textContent = String(status.replacement);
    element("remaining-count").textContent = String(status.remaining);
    return status;
  }

  function showReview() {
    reviewPanel.hidden = false;
    completionPanel.hidden = true;
    renderCurrentImage();
  }

  function showCompletion() {
    const status = updateSummary();
    reviewPanel.hidden = true;
    completionPanel.hidden = false;
    element("attestation-row").hidden = !status.canCreateReceipt;
    receiptButton.hidden = !status.canCreateReceipt;
    receiptButton.disabled = !status.canCreateReceipt || !attestation.checked || receiptCreated;
    element("completion-message").textContent = status.canCreateReceipt
      ? "All 80 images loaded and were accepted. Confirm the bounded acceptance before creating the receipt."
      : `${status.replacement} image${status.replacement === 1 ? "" : "s"} require replacement. No acceptance receipt can be created.`;
  }

  function renderCurrentImage() {
    const asset = assets[currentIndex];
    const decision = decisions[currentIndex];
    currentImageLoaded = false;
    element("packet-position").textContent = `PACKET ${asset.fixtureIndex + 1} OF 16`;
    element("image-heading").textContent = `Image ${asset.assetIndex + 1} of 5`;
    reviewImage.alt = `Synthetic holdout image ${currentIndex + 1} of ${assets.length}`;
    imageState.textContent = "Loading image...";
    imageState.className = "image-state";
    acceptButton.disabled = true;
    replaceButton.disabled = true;
    backButton.disabled = currentIndex === 0;
    const badge = element("decision-badge");
    badge.textContent = decision === "accepted" ? "Accepted" :
      decision === "replacement_required" ? "Needs replacement" : "Not reviewed";
    badge.className = `decision-badge${decision === "accepted" ? " accepted" :
      decision === "replacement_required" ? " replacement" : ""}`;
    reviewImage.src = `assets/${encodeURIComponent(asset.fileName)}`;
    if (reviewImage.complete) {
      if (reviewImage.naturalWidth > 0) markImageReady();
      else markImageError();
    }
    updateSummary();
  }

  function markImageReady() {
    currentImageLoaded = true;
    imageState.textContent = "Image loaded";
    imageState.className = "image-state ready";
    acceptButton.disabled = receiptCreated;
    replaceButton.disabled = receiptCreated;
  }

  function markImageError() {
    currentImageLoaded = false;
    imageState.textContent = "Image unavailable. This item cannot be accepted.";
    imageState.className = "image-state error";
    acceptButton.disabled = true;
    replaceButton.disabled = true;
  }

  function decide(value) {
    if (!currentImageLoaded || receiptCreated) return;
    decisions[currentIndex] = value;
    updateSummary();
    const nextUndecided = decisions.findIndex((decision, index) => index > currentIndex && decision === null);
    if (nextUndecided >= 0) {
      currentIndex = nextUndecided;
      renderCurrentImage();
      return;
    }
    const anyUndecided = decisions.findIndex((decision) => decision === null);
    if (anyUndecided >= 0) {
      currentIndex = anyUndecided;
      renderCurrentImage();
      return;
    }
    showCompletion();
  }

  async function createReceipt() {
    if (!attestation.checked || receiptCreated) return;
    receiptButton.disabled = true;
    try {
      const receipt = core.buildAcceptanceReceipt(registry, decisions, new Date().toISOString());
      const digest = await core.receiptSha256(receipt);
      const blob = new Blob([`${JSON.stringify(receipt, null, 2)}\n`], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "tina-acceptance.v1.json";
      link.click();
      URL.revokeObjectURL(url);
      receiptCreated = true;
      element("receipt-digest").value = digest;
      element("receipt-result").hidden = false;
      element("completion-message").textContent =
        "Receipt created for this exact synthetic corpus. Return to the CaseProof task to continue the separately gated evaluation.";
    } catch {
      element("completion-message").textContent =
        "Receipt creation failed closed. Reload the reviewer and complete the review again.";
      receiptButton.disabled = false;
    }
  }

  reviewImage.addEventListener("load", markImageReady);
  reviewImage.addEventListener("error", markImageError);
  acceptButton.addEventListener("click", () => decide("accepted"));
  replaceButton.addEventListener("click", () => decide("replacement_required"));
  backButton.addEventListener("click", () => {
    if (currentIndex > 0) {
      currentIndex -= 1;
      renderCurrentImage();
    }
  });
  element("return-button").addEventListener("click", () => {
    const firstReplacement = decisions.indexOf("replacement_required");
    currentIndex = firstReplacement >= 0 ? firstReplacement : 0;
    showReview();
  });
  attestation.addEventListener("change", () => {
    receiptButton.disabled = !attestation.checked || receiptCreated;
  });
  receiptButton.addEventListener("click", createReceipt);
  element("copy-button").addEventListener("click", async () => {
    const digest = element("receipt-digest").value;
    try {
      await navigator.clipboard.writeText(digest);
      element("copy-status").textContent = "Digest copied.";
    } catch {
      element("receipt-digest").select();
      element("copy-status").textContent = "Digest selected for copying.";
    }
  });

  showReview();
})();
