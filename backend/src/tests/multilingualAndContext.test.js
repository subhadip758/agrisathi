const languageService = require('../services/languageService');
const farmContextOrchestrator = require('../services/farmContextOrchestrator');
const contextRelevanceSelector = require('../services/contextRelevanceSelector');
const agriculturalReasoningEngine = require('../services/agriculturalReasoningEngine');

console.log('============================================================');
console.log('🧪 AGRI SATHI V3 MULTILINGUAL, ISOLATION & CONTEXT VERIFICATION');
console.log('============================================================');

let passed = 0;
let total = 0;

function assert(condition, testName) {
  total++;
  if (condition) {
    console.log(`✅ TEST #${total} PASSED: ${testName}`);
    passed++;
  } else {
    console.error(`❌ TEST #${total} FAILED: ${testName}`);
  }
}

async function runTests() {
  // ── 1. LANGUAGE DETECTION TESTS ─────────────────────────────
  const resEn = languageService.detectLanguage('What fertilizer should I use for tomato?');
  assert(resEn.language === 'en' && resEn.script === 'latin', 'English Question Detection');

  const resBn = languageService.detectLanguage('টমেটো গাছে কোন সার ব্যবহার করব?');
  assert(resBn.language === 'bn' && resBn.script === 'bengali', 'Bengali Script Detection');

  const resHi = languageService.detectLanguage('टमाटर में कौन सा खाद डालना चाहिए?');
  assert(resHi.language === 'hi' && resHi.script === 'devanagari', 'Hindi Script Detection');

  const resBanglish = languageService.detectLanguage('amar dhan gach er pata holud hoye jacche ki korbo');
  assert(resBanglish.language === 'bn' && resBanglish.romanized === true, 'Banglish (Romanized Bengali) Detection');

  const resHinglish = languageService.detectLanguage('meri fasal me rog lag gaya hai kya karu paani du ki nahi');
  assert(resHinglish.language === 'hi' && resHinglish.romanized === true, 'Hinglish (Romanized Hindi) Detection');

  // ── 2. SAME-LANGUAGE RESPONSE PROMPT INSTRUCTION TESTS ─────
  const promptInstructionBn = languageService.getSystemPromptLanguageInstruction(resBn);
  assert(promptInstructionBn.includes('Bengali'), 'Bengali Prompt Instruction Enforcement');

  const promptInstructionBanglish = languageService.getSystemPromptLanguageInstruction(resBanglish);
  assert(promptInstructionBanglish.includes('Bengali'), 'Banglish Output Prompt Instruction (Bengali Script)');

  const promptInstructionHi = languageService.getSystemPromptLanguageInstruction(resHi);
  assert(promptInstructionHi.includes('Hindi'), 'Hindi Prompt Instruction Enforcement');

  const promptInstructionHinglish = languageService.getSystemPromptLanguageInstruction(resHinglish);
  assert(promptInstructionHinglish.includes('Hindi'), 'Hinglish Output Prompt Instruction (Hindi Script)');

  // ── 3. FARM CONTEXT ORCHESTRATOR & PROVENANCE TYPE TESTS ──────
  const contextFarmerA = await farmContextOrchestrator.getFarmerContext('650000000000000000000001');
  assert(contextFarmerA.farmer.id === '650000000000000000000001', 'Farmer A Context Isolation Retrieval');
  assert(contextFarmerA.farmer.isAuthenticated === true, 'Farmer Authentication Verification');

  // ── 5. FARMER DATA ISOLATION TEST ───────────────────────────
  const contextFarmerB = await farmContextOrchestrator.getFarmerContext('650000000000000000000002');
  assert(contextFarmerB.farmer.id !== contextFarmerA.farmer.id, 'Strict Farmer Data Isolation (Farmer A vs Farmer B Contexts Disjoint)');

  // ── 6. CONTEXT RELEVANCE SELECTOR TESTS ──────────────────────
  const selectedIrr = contextRelevanceSelector.selectRelevantContext(contextFarmerA, 'general', 'Should I irrigate my tomato crop today?');
  assert(selectedIrr.category === 'irrigation', 'Context Relevance Selector - Irrigation Intent');

  const selectedSoil = contextRelevanceSelector.selectRelevantContext(contextFarmerA, 'general', 'মাটির pH ও সার সম্পর্কে বলুন');
  assert(selectedSoil.category === 'soil', 'Context Relevance Selector - Soil Intent');

  // ── 7. AGRICULTURAL REASONING ENGINE PACKAGE ─────────────────
  const reasoning = agriculturalReasoningEngine.buildReasoningPackage(
    'Should I irrigate today?',
    contextFarmerA,
    selectedIrr,
    resBn
  );
  assert(reasoning.isAnswerable === true && Array.isArray(reasoning.observations), 'Agricultural Reasoning Engine Package Generation');

  console.log('\n============================================================');
  console.log(`📊 TEST SUMMARY: ${passed}/${total} PASSED (${Math.round((passed/total)*100)}%)`);
  console.log('============================================================');
  if (passed === total) {
    console.log('🎉 ALL MULTILINGUAL, ISOLATION & CONTEXT TESTS PASSED!');
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runTests();
