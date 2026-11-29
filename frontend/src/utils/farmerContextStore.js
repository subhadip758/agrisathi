/**
 * Central Farmer Active Input Store
 * Tracks inputs entered by farmers across Soil, Irrigation, Yield, and Market sections
 * and automatically syncs them to the Chatbot context.
 */

const STORAGE_KEY = 'agrisathi_farmer_active_context';

export const saveFarmerSectionInput = (sectionName, inputData, options = {}) => {
  try {
    const existing = getFarmerActiveContext();
    const updated = {
      ...existing,
      [sectionName]: {
        ...inputData,
        updatedAt: new Date().toISOString()
      },
      lastUpdatedSection: sectionName,
      lastUpdatedAt: new Date().toISOString()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    // Dispatch custom window event only when requested (avoid infinite loops during passive bridge reads)
    if (options.emitEvent !== false) {
      window.dispatchEvent(new CustomEvent('agrisathi_farmer_context_updated', { detail: updated }));
    }
  } catch (err) {
    console.warn('Failed to save farmer context:', err);
  }
};

export const getFarmerActiveContext = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const ctx = raw ? JSON.parse(raw) : {};

    // Auto-hydrate from existing page stores even if user hasn't edited in this session
    if (!ctx.profile) {
      try {
        const p = localStorage.getItem('agrisathi_profile');
        if (p) ctx.profile = JSON.parse(p);
      } catch (_) {}
    }
    if (!ctx.soil) {
      try {
        const s = localStorage.getItem('agrisathi_latest_soil_test');
        if (s) ctx.soil = JSON.parse(s);
      } catch (_) {}
    }
    if (!ctx.irrigation) {
      try {
        const irr = localStorage.getItem('agrisathi_irrigation_history');
        if (irr) {
          const parsedIrr = JSON.parse(irr);
          if (Array.isArray(parsedIrr) && parsedIrr.length > 0) {
            ctx.irrigation = parsedIrr[0];
          }
        }
      } catch (_) {}
    }
    return ctx;
  } catch (err) {
    return {};
  }
};

export const clearFarmerActiveContext = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (_) {}
};
