export type Language = 'uz' | 'en' | 'ru';

export type NavSectionId =
  | 'home'
  | 'theory'
  | 'classical'
  | 'modern'
  | 'optimal'
  | 'sobolev'
  | 'computational'
  | 'selection'
  | 'error'
  | 'visualization'
  | 'equations'
  | 'experiments'
  | 'references'
  | 'documentation';

export interface Translations {
  appName: string;
  stageTag: string;
  navGroups: {
    active: string;
    planned: string;
  };
  nav: Record<NavSectionId, string>;
  themeLight: string;
  themeDark: string;
  openMenu: string;
  closeMenu: string;
  dashboard: {
    heading: string;
    subtitle: string;
    methodsCountLabel: string;
    methodsCountNote: string;
    computationsLabel: string;
    computationsNote: string;
    spacesLabel: string;
    spacesNote: string;
    testsLabel: string;
    testsNote: string;
    quickTitle: string;
    quickSubtitle: string;
    openCalculator: string;
    openParserLab: string;
    recentTitle: string;
    recentEmpty: string;
    exportJson: string;
    exportCsv: string;
    clearHistory: string;
    reopen: string;
    deleteRecord: string;
    colExpression: string;
    colBounds: string;
    colMethod: string;
    colResult: string;
    colError: string;
    colStatus: string;
    colActions: string;
  };
  calc: {
    heading: string;
    subtitle: string;
    exprLabel: string;
    exprPlaceholder: string;
    lowerLabel: string;
    upperLabel: string;
    nLabel: string;
    presetLabel: string;
    presetCustom: string;
    presetPolyX2: string;
    presetPolyX5: string;
    presetExp: string;
    presetSin: string;
    presetRational: string;
    presetLn: string;
    presetGaussian: string;
    presetSingSqrt: string;
    presetSingTan: string;
    computeBtn: string;
    saveBtn: string;
    savedFeedback: string;
    formulaPreview: string;
    resultHeading: string;
    valueLabel: string;
    methodLabel: string;
    methodTrap: string;
    paramsLabel: string;
    stepSizeLabel: string;
    evalPointsLabel: string;
    elapsedLabel: string;
    theoreticalHeading: string;
    theoreticalNoteEstimated: string;
    theoreticalNoteUnavailable: string;
    theoreticalNoteZero: string;
    estimatedM2Label: string;
    empiricalHeading: string;
    refMethodLabel: string;
    refMethodName: string;
    refValueLabel: string;
    exactValueLabel: string;
    absErrorLabel: string;
    relErrorLabel: string;
    relNearZeroWarn: string;
    statusLabel: string;
    statusVerified: string;
    statusWarning: string;
    statusUnverified: string;
    statusFailed: string;
    plotTitle: string;
    plotNoteTruncated: string;
    plotLegendCurve: string;
    plotLegendTrap: string;
    showTrapezoids: string;
    errorHeading: string;
    reversedBoundsNote: string;
    independentNote: string;
    emptyStatePrompt: string;
  };
  lab: {
    heading: string;
    subtitle: string;
    parserTitle: string;
    parserDesc: string;
    testInputLabel: string;
    allowedVarsLabel: string;
    parseBtn: string;
    safetySamplesLabel: string;
    parseValid: string;
    parseRejected: string;
    tokensTitle: string;
    astTitle: string;
    latexTitle: string;
    metricsNodes: string;
    metricsDepth: string;
    metricsLimit: string;
    metricsEval: string;
    metricsEvalAt: string;
    testsTitle: string;
    testsDesc: string;
    runTestsBtn: string;
    passedLabel: string;
    failedLabel: string;
    durationLabel: string;
    colTestGroup: string;
    colTestName: string;
    colTestDetail: string;
    colTestStatus: string;
  };
  docs: {
    heading: string;
    subtitle: string;
    archTitle: string;
    archBody: string;
    stackTitle: string;
    stackNote: string;
    securityTitle: string;
    securityPoints: string[];
    dbTitle: string;
    dbNote: string;
    roadmapTitle: string;
    limitationsTitle: string;
    limitations: string[];
    runCmdTitle: string;
    colStage: string;
    colScope: string;
    colState: string;
    stateDone: string;
    statePlanned: string;
  };
  planned: {
    badge: string;
    heading: string;
    body: string;
    scopeTitle: string;
    honestNote: string;
    goToStage1: string;
  };
  stages: Record<number, { title: string; scope: string }>;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  uz: {
    appName: 'Optimal Quadrature Laboratory',
    stageTag: '1–8 bosqichlar · To‘liq laboratoriya',
    navGroups: {
      active: 'Asosiy modullar',
      planned: 'Tahlil va hujjatlar',
    },
    nav: {
      home: 'Bosh sahifa',
      theory: 'Nazariya',
      classical: 'Klassik usullar',
      modern: 'Zamonaviy usullar',
      optimal: 'Optimal kvadratura',
      sobolev: 'Sobolev laboratoriyasi',
      computational: 'Hisoblash laboratoriyasi',
      selection: 'Usul tanlash',
      error: 'Xato tahlili',
      visualization: 'Vizualizatsiya',
      equations: 'Integral tenglamalar',
      experiments: 'Tajribalar',
      references: 'Adabiyotlar',
      documentation: 'Hujjatlar',
    },
    themeLight: 'Yorug‘ rejim',
    themeDark: 'Qorong‘i rejim',
    openMenu: 'Menyuni ochish',
    closeMenu: 'Menyuni yopish',
    dashboard: {
      heading: 'Ilmiy kvadratura laboratoriyasi',
      subtitle:
        'Aniq integrallar, Sobolev L₂⁽ᵐ⁾ optimal formulalari va integral tenglamalarni xavfsiz AST parser hamda mustaqil verifikatsiya bilan hisoblash.',
      methodsCountLabel: 'Faol usullar',
      methodsCountNote: '14 kvadratura · 3 vaznli · 4 tenglama',
      computationsLabel: 'Saqlangan hisoblar',
      computationsNote: 'Brauzer bazasida (localStorage)',
      spacesLabel: 'Qo‘llanilgan fazo',
      spacesNote: 'C²[a,b] va Sobolev L₂⁽ᵐ⁾(0,1)',
      testsLabel: 'Tekshiruv testlari',
      testsNote: 'Parser, kvadratura, Sobolev, tenglamalar',
      quickTitle: 'Tezkor hisoblash',
      quickSubtitle:
        'Ifoda, oraliq va bo‘laklar soni N ni kiriting. Natija darhol tarkibiy trapetsiya usuli bilan hisoblanadi va Gauss-Legendre (16×64) bilan tekshiriladi.',
      openCalculator: 'Klassik kalkulyatorga o‘tish',
      openParserLab: 'Parser va testlarni ochish',
      recentTitle: 'So‘nggi hisoblar tarixi',
      recentEmpty:
        'Hozircha saqlangan hisoblar yo‘q. Integralni hisoblab, "Natijani saqlash" tugmasini bosing.',
      exportJson: 'JSON eksport',
      exportCsv: 'CSV eksport',
      clearHistory: 'Tarixni tozalash',
      reopen: 'Ochish',
      deleteRecord: 'O‘chirish',
      colExpression: 'Ifoda',
      colBounds: 'Oraliq',
      colMethod: 'Usul',
      colResult: 'Natija',
      colError: 'Amaliy xato',
      colStatus: 'Holat',
      colActions: 'Amal',
    },
    calc: {
      heading: 'Aniq integralni hisoblash (Klassik)',
      subtitle:
        'Tarkibiy trapetsiya formulasi bilan hisoblash, xavfsiz AST tekshiruvi va mustaqil 16 nuqtali Gauss-Legendre (64 panel) bilan qiyoslash.',
      exprLabel: 'Integral ostidagi funksiya f(x)',
      exprPlaceholder: 'Masalan: exp(x) yoki 1 / (1 + x^2)',
      lowerLabel: 'Quyi chegara a',
      upperLabel: 'Yuqori chegara b',
      nLabel: 'Bo‘laklar soni N (1–10 000)',
      presetLabel: 'Tekshirilgan etalon misollar',
      presetCustom: 'Maxsus ifoda',
      presetPolyX2: 'Polinom: x² [0, 1]',
      presetPolyX5: 'Polinom: x⁵ [0, 1]',
      presetExp: 'exp(x) [0, 1]',
      presetSin: 'sin(x) [0, π]',
      presetRational: '1/(1+x²) [0, 1]',
      presetLn: 'ln(1+x²) [0, 1]',
      presetGaussian: 'exp(-x²) [0, 1]',
      presetSingSqrt: '1/√x [0, 1] (maxsus)',
      presetSingTan: 'tan(2x) [0, 1] (qutb)',
      computeBtn: 'Hisoblash',
      saveBtn: 'Natijani saqlash',
      savedFeedback: 'Tarixga saqlandi',
      formulaPreview: 'LaTeX ifoda (tilga bog‘liq emas)',
      resultHeading: 'Hisob natijasi va verifikatsiya',
      valueLabel: 'Integral qiymati',
      methodLabel: 'Asosiy usul',
      methodTrap: 'Tarkibiy trapetsiya usuli',
      paramsLabel: 'Parametrlar',
      stepSizeLabel: 'Qadam h',
      evalPointsLabel: 'Tugunlar soni',
      elapsedLabel: 'Hisoblash vaqti',
      theoreticalHeading: 'Nazariy xato bahosi (alohida)',
      theoreticalNoteEstimated:
        'Raqamli markaziy ayirma orqali M₂ = max|f″(x)| baholanib hisoblangan. Bu simvolik isbot emas, amaliy nazariy yuqori chegara bahosi.',
      theoreticalNoteUnavailable:
        'Ikkinchi hosilani ishonchli baholab bo‘lmadi (funksiya chegarada silliq emas yoki qiymat katta).',
      theoreticalNoteZero: 'Oraliq uzunligi nolga teng (a = b), xato 0.',
      estimatedM2Label: 'Baholangan M₂',
      empiricalHeading: 'Amaliy xato va mustaqil tekshiruv',
      refMethodLabel: 'Tekshiruv usuli',
      refMethodName: 'Tarkibiy Gauss-Legendre (16×64)',
      refValueLabel: 'Mustaqil etalon qiymat',
      exactValueLabel: 'Analitik aniq qiymat',
      absErrorLabel: 'Absolyut xato',
      relErrorLabel: 'Nisbiy xato',
      relNearZeroWarn: 'Etalon qiymat nolga yaqin bo‘lgani uchun nisbiy xato ko‘rsatilmaydi.',
      statusLabel: 'Tekshiruv holati',
      statusVerified: '✓ Verifikatsiyadan o‘tdi',
      statusWarning: '▲ Ogohlantirish',
      statusUnverified: '○ Tekshirilmagan',
      statusFailed: '✕ Rad etildi',
      plotTitle: 'Funksiya grafigi va trapetsiya sohalari',
      plotNoteTruncated:
        'Vizual ravshanlik uchun grafikda 48 ta bir tekis tanlangan trapetsiya ko‘rsatilmoqda; hisob to‘liq N da bajarilgan.',
      plotLegendCurve: 'f(x) egri chizig‘i',
      plotLegendTrap: 'Trapetsiya yaqinlashishi',
      showTrapezoids: 'Trapetsiyalarni ko‘rsatish',
      errorHeading: 'Hisoblash rad etildi',
      reversedBoundsNote: 'Eslatma: b < a bo‘lgani uchun integral ishorasi teskari olindi.',
      independentNote:
        'Qoidaga binoan metod o‘zi bilan tekshirilmaydi: trapetsiya natijasi alohida Gauss-Legendre (16×64) usuli yoki analitik yechim bilan solishtiriladi.',
      emptyStatePrompt: 'Natijani ko‘rish uchun "Hisoblash" tugmasini bosing.',
    },
    lab: {
      heading: 'Hisoblash laboratoriyasi: AST parser va testlar',
      subtitle:
        'eval() va xavfli parsing kutubxonalarisiz yozilgan ruxsat etilgan ro‘yxatga asoslangan AST parser hamda 1-bosqich avtomatik testlar to‘plami.',
      parserTitle: 'Xavfsiz AST parser inspektori',
      parserDesc:
        'Har qanday matematik ifodani kiriting va uning tokenlari, abstrakt sintaksis daraxti (AST), LaTeX ko‘rinishi va xavfsizlik cheklovlarini tekshiring.',
      testInputLabel: 'Tekshiriladigan ifoda',
      allowedVarsLabel: 'Ruxsat etilgan o‘zgaruvchilar',
      parseBtn: 'Tahlil qilish',
      safetySamplesLabel: 'Xavfsizlik sinovlari:',
      parseValid: '✓ Xavfsiz va to‘g‘ri AST qurildi',
      parseRejected: '✕ Parser rad etdi',
      tokensTitle: 'Tokenlar oqimi',
      astTitle: 'AST daraxti (JSON)',
      latexTitle: 'LaTeX chiqishi',
      metricsNodes: 'AST tugunlari',
      metricsDepth: 'Chuqurlik',
      metricsLimit: 'Cheklov',
      metricsEval: 'Sinov qiymati',
      metricsEvalAt: 'Nuqta',
      testsTitle: 'Avtomatik tekshiruv testlari (1–8 bosqichlar)',
      testsDesc:
        'Parser xavfsizligi, amallar ustuvorligi, zamonaviy kvadraturalar, Sobolev L₂⁽ᵐ⁾, integral tenglamalar va eksport testlari.',
      runTestsBtn: 'Testlarni ishga tushirish',
      passedLabel: 'O‘tdi',
      failedLabel: 'Yiqildi',
      durationLabel: 'Vaqt',
      colTestGroup: 'Guruh',
      colTestName: 'Test nomi',
      colTestDetail: 'Natija izohi',
      colTestStatus: 'Holat',
    },
    docs: {
      heading: 'Tizim arxitekturasi va hujjatlar',
      subtitle:
        'Modul chegaralari, xavfsizlik qoidalari, PostgreSQL sxemasi, ishga tushirish buyruqlari va ma’lum cheklovlar.',
      archTitle: 'Tizim arxitekturasi',
      archBody:
        'Kod bazasi mustaqil qatlamlarga ajratilgan: src/core/parser (AST parser va LaTeX), src/core/quadrature (14 klassik/zamonaviy + 3 vaznli usul), src/core/sobolev (L₂⁽ᵐ⁾ optimal formula), src/core/equations (Fredholm/Volterra), src/core/learning (usul tanlash), src/core/storage (Zod repository), src/core/reports (LaTeX/Python) va src/core/tests.',
      stackTitle: 'Muhitga moslashuv eslatmasi',
      stackNote:
        'Master prompt Python/FastAPI va PostgreSQL stackini tavsiya qiladi. Ushbu ishchi muhit Node.js + React + TypeScript + Vite da ishlaydi, shuning uchun barcha hisob-kitoblar brauzerda TypeScript dvigatelida bajariladi; PostgreSQL uchun schema.sql loyihasi db/schema.sql faylida tayyorlangan.',
      securityTitle: 'Xavfsizlik choralari',
      securityPoints: [
        'Foydalanuvchi ifodasi hech qachon eval(), new Function() yoki tekshirilmagan parserga berilmaydi.',
        'Tokenizator va rekursiv tushuvchi parser faqat ruxsat etilgan funksiya, konstanta va amallarni qabul qiladi.',
        'Ifoda uzunligi (256 belgi), AST tugunlari (128), ichma-ich chuqurlik (24) va hisoblash vaqti (500 ms) cheklangan.',
        'Barcha saqlangan yozuvlar Zod sxemasi orqali tekshiriladi va Python eksporti ham eval() siz AST dan quriladi.',
      ],
      dbTitle: 'PostgreSQL sxemasi loyihasi (db/schema.sql)',
      dbNote:
        'Tarix localStorage repository orqali saqlanadi; backend ulanganda bir xil interfeys PostgreSQL bilan ishlaydi.',
      roadmapTitle: '8 bosqichli reja holati',
      limitationsTitle: 'Ma’lum cheklovlar',
      limitations: [
        'Hisob-kitoblar brauzerda IEEE 754 ikkilamchi aniqlikda (double precision) bajariladi; mpmath ixtiyoriy aniqligi mavjud emas.',
        'Nazariy xato bahosi markaziy ayirma orqali M₂ ni raqamli baholaydi; simvolik ikkinchi hosila ishlatilmaydi.',
        'Jonli Python/FastAPI backend va PostgreSQL ulanishi ushbu brauzer konteynerida faol emas (db/schema.sql tayyorlangan).',
        'Sobolev m = 5 va yuqori N da chiziqli sistema shartlanganlik soni κ∞ oshishi mumkin — natija bilan birga κ∞ doim ko‘rsatiladi.',
        'Diskret integral tenglama tizimi bo‘yicha xulosa uzluksiz tenglama uchun qat’iy isbot emas; barqarorlik N va 2N da tekshiriladi.',
      ],
      runCmdTitle: 'Ishga tushirish va test buyruqlari',
      colStage: 'Bosqich',
      colScope: 'Mazmuni',
      colState: 'Holat',
      stateDone: 'Bajarildi',
      statePlanned: 'Rejalashtirilgan',
    },
    planned: {
      badge: 'Rejalashtirilgan modul',
      heading: 'Ushbu bo‘lim hali bajarilmagan',
      body: 'Master prompt talabiga binoan hozir faqat 1-bosqich bajarildi. Soxta natija yoki ishlamaydigan tugma ko‘rsatilmaydi.',
      scopeTitle: 'Rejalashtirilgan tarkib',
      honestNote:
        'Keyingi bosqich tasdiqlangandan so‘ng ushbu modul haqiqiy matematik algoritmlar va avtomatik testlar bilan qo‘shiladi.',
      goToStage1: '1-bosqich kalkulyatoriga qaytish',
    },
    stages: {
      1: {
        title: '1-bosqich',
        scope: 'Karkas: arxitektura, xavfsiz AST parser, baza sxemasi/repository, bitta integralni brauzerda hisoblash.',
      },
      2: {
        title: '2-bosqich',
        scope: 'Klassik va zamonaviy kvadratura usullari (to‘rtburchak, Simpson 1/3 va 3/8, Romberg, Clenshaw-Curtis, Gauss-Legendre/Kronrod, adaptiv, tanh-sinh, Monte-Karlo, Sobol).',
      },
      3: {
        title: '3-bosqich',
        scope: 'Optimal Sobolev moduli L₂⁽ᵐ⁾(0,1), G(x), F(x), koeffitsiyentlar tizimi, ||ℓ|| normasi, Peano yadrosi va ekstremal funksiya.',
      },
      4: {
        title: '4-bosqich',
        scope: 'Xato tahlili, logarifmik yaqinlashish grafiklari, vaqt-N, PNG/SVG eksport va avtomatik usul tanlash.',
      },
      5: {
        title: '5-bosqich',
        scope: 'Fredholm II tur integral tenglamalari (Nyström, iteratsiya, kollokatsiya, Galyorkin) va yechim holatlari tasnifi.',
      },
      6: {
        title: '6-bosqich',
        scope: 'Volterra II tur, I tur (Tixonov regulyarizatsiyasi), chiziqsiz va singulyar integral tenglamalar.',
      },
      7: {
        title: '7-bosqich',
        scope: 'O‘xshash masalalarni bazadan qidirish va faqat tekshirilgan natijalardan o‘rganuvchi usul tanlash tizimi.',
      },
      8: {
        title: '8-bosqich',
        scope: 'Hisobot eksporti (PDF/Excel/CSV/LaTeX/Python), 3 til yakunlash, deployment, README va API hujjatlari.',
      },
    },
  },

  en: {
    appName: 'Optimal Quadrature Laboratory',
    stageTag: 'Stages 1–8 · Full Laboratory',
    navGroups: {
      active: 'Core Modules',
      planned: 'Analysis & Docs',
    },
    nav: {
      home: 'Home',
      theory: 'Theory',
      classical: 'Classical',
      modern: 'Modern',
      optimal: 'Optimal Quadrature',
      sobolev: 'Sobolev Lab',
      computational: 'Computational Lab',
      selection: 'Method Selection',
      error: 'Error Analysis',
      visualization: 'Visualization',
      equations: 'Integral Equations',
      experiments: 'Experiments',
      references: 'References',
      documentation: 'Documentation',
    },
    themeLight: 'Light mode',
    themeDark: 'Dark mode',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    dashboard: {
      heading: 'Scientific Quadrature Laboratory',
      subtitle:
        'Definite integrals, Sobolev L₂⁽ᵐ⁾ optimal formulas, and integral equations computed with a safe AST parser and independent verification.',
      methodsCountLabel: 'Active methods',
      methodsCountNote: '14 quadrature · 3 weighted · 4 eq',
      computationsLabel: 'Saved computations',
      computationsNote: 'Browser store (localStorage)',
      spacesLabel: 'Active spaces',
      spacesNote: 'C²[a,b] & Sobolev L₂⁽ᵐ⁾(0,1)',
      testsLabel: 'Verification tests',
      testsNote: 'Parser, quadrature, Sobolev, equations',
      quickTitle: 'Quick Compute',
      quickSubtitle:
        'Enter an integrand, bounds, and subinterval count N to evaluate with the Composite Trapezoidal Rule and verify independently via Gauss-Legendre (16×64).',
      openCalculator: 'Open Classical Calculator',
      openParserLab: 'Open Parser & Tests',
      recentTitle: 'Recent Computation History',
      recentEmpty:
        'No saved computations yet. Compute an integral and click "Save result".',
      exportJson: 'Export JSON',
      exportCsv: 'Export CSV',
      clearHistory: 'Clear history',
      reopen: 'Open',
      deleteRecord: 'Delete',
      colExpression: 'Expression',
      colBounds: 'Bounds',
      colMethod: 'Method',
      colResult: 'Result',
      colError: 'Empirical Error',
      colStatus: 'Status',
      colActions: 'Action',
    },
    calc: {
      heading: 'Definite Integral Calculator (Classical)',
      subtitle:
        'Composite Trapezoidal Rule with allow-listed AST parsing, domain/singularity checks, and independent 16-point Gauss-Legendre (64 panels) verification.',
      exprLabel: 'Integrand f(x)',
      exprPlaceholder: 'e.g. exp(x) or 1 / (1 + x^2)',
      lowerLabel: 'Lower bound a',
      upperLabel: 'Upper bound b',
      nLabel: 'Subintervals N (1–10,000)',
      presetLabel: 'Verified Benchmark Presets',
      presetCustom: 'Custom expression',
      presetPolyX2: 'Polynomial: x² [0, 1]',
      presetPolyX5: 'Polynomial: x⁵ [0, 1]',
      presetExp: 'exp(x) [0, 1]',
      presetSin: 'sin(x) [0, π]',
      presetRational: '1/(1+x²) [0, 1]',
      presetLn: 'ln(1+x²) [0, 1]',
      presetGaussian: 'exp(-x²) [0, 1]',
      presetSingSqrt: '1/√x [0, 1] (singular)',
      presetSingTan: 'tan(2x) [0, 1] (pole)',
      computeBtn: 'Compute',
      saveBtn: 'Save result',
      savedFeedback: 'Saved to history',
      formulaPreview: 'LaTeX formula (language-invariant)',
      resultHeading: 'Result & Independent Verification',
      valueLabel: 'Computed Integral',
      methodLabel: 'Primary Method',
      methodTrap: 'Composite Trapezoidal Rule',
      paramsLabel: 'Parameters',
      stepSizeLabel: 'Step size h',
      evalPointsLabel: 'Nodes',
      elapsedLabel: 'Elapsed time',
      theoreticalHeading: 'Theoretical Error Bound (Separate)',
      theoreticalNoteEstimated:
        'Estimated via central finite differences for M₂ = max|f″(x)|. This is a numerical upper-bound estimate, not a symbolic proof.',
      theoreticalNoteUnavailable:
        'Second derivative could not be bounded reliably on this interval.',
      theoreticalNoteZero: 'Degenerate zero-width interval (a = b); exact error is 0.',
      estimatedM2Label: 'Estimated M₂',
      empiricalHeading: 'Empirical Error & Independent Verification',
      refMethodLabel: 'Reference Method',
      refMethodName: 'Composite Gauss-Legendre (16×64)',
      refValueLabel: 'Independent Reference',
      exactValueLabel: 'Analytical Exact Value',
      absErrorLabel: 'Absolute Error',
      relErrorLabel: 'Relative Error',
      relNearZeroWarn: 'Reference value is near zero; relative error is suppressed.',
      statusLabel: 'Verification Status',
      statusVerified: '✓ Verified',
      statusWarning: '▲ Warning',
      statusUnverified: '○ Unverified',
      statusFailed: '✕ Rejected',
      plotTitle: 'Function Plot & Trapezoid Approximation',
      plotNoteTruncated:
        'Showing 48 evenly spaced trapezoids for visual clarity; computation used full N.',
      plotLegendCurve: 'f(x) curve',
      plotLegendTrap: 'Trapezoid panels',
      showTrapezoids: 'Show trapezoids',
      errorHeading: 'Computation Rejected',
      reversedBoundsNote: 'Note: b < a, so the integral sign has been negated.',
      independentNote:
        'A method is never verified with itself: Trapezoidal output is checked against an independent Gauss-Legendre (16×64) rule or an exact analytical benchmark.',
      emptyStatePrompt: 'Click "Compute" to evaluate the integral.',
    },
    lab: {
      heading: 'Computational Lab: AST Parser & Tests',
      subtitle:
        'Zero-eval allow-listed AST parser inspector paired with the executable Stage 1 verification test suite.',
      parserTitle: 'Safe AST Parser Inspector',
      parserDesc:
        'Enter any expression to inspect tokens, AST structure, LaTeX output, node/depth limits, and security rejections.',
      testInputLabel: 'Expression to inspect',
      allowedVarsLabel: 'Allowed variables',
      parseBtn: 'Parse',
      safetySamplesLabel: 'Safety probes:',
      parseValid: '✓ Safe, valid AST constructed',
      parseRejected: '✕ Rejected by parser',
      tokensTitle: 'Token Stream',
      astTitle: 'AST Tree (JSON)',
      latexTitle: 'LaTeX Output',
      metricsNodes: 'AST Nodes',
      metricsDepth: 'Depth',
      metricsLimit: 'Limits',
      metricsEval: 'Sample Value',
      metricsEvalAt: 'At',
      testsTitle: 'Automated Verification Suite (Stages 1–8)',
      testsDesc:
        'Checks parser security, precedence, modern quadrature rules, Sobolev L₂⁽ᵐ⁾, integral equations, and eval-free exports.',
      runTestsBtn: 'Run Tests',
      passedLabel: 'Passed',
      failedLabel: 'Failed',
      durationLabel: 'Duration',
      colTestGroup: 'Group',
      colTestName: 'Test',
      colTestDetail: 'Detail',
      colTestStatus: 'Status',
    },
    docs: {
      heading: 'System Architecture & Documentation',
      subtitle:
        'Module boundaries, security safeguards, PostgreSQL schema blueprint, run commands, and known limitations.',
      archTitle: 'System Architecture',
      archBody:
        'Code is organized into pure domain modules: src/core/parser (AST parser & LaTeX), src/core/quadrature (14 classical/modern + 3 weighted rules), src/core/sobolev (L₂⁽ᵐ⁾ optimal formulas), src/core/equations (Fredholm/Volterra), src/core/learning (method selection), src/core/storage (Zod repository), src/core/reports (LaTeX/Python), and src/core/tests.',
      stackTitle: 'Runtime Adaptation Note',
      stackNote:
        'The master prompt specifies Python/FastAPI and PostgreSQL. This workspace runs Node.js + React + TypeScript + Vite, so all computations run natively in TypeScript in the browser, while the PostgreSQL schema blueprint is provided at db/schema.sql.',
      securityTitle: 'Verified Security Safeguards',
      securityPoints: [
        'User expressions are never passed to eval(), new Function(), or unsanitized expression parsers.',
        'Tokenizer and recursive-descent parser strictly allow only whitelisted functions, constants, and operators.',
        'Hard limits bound input length (256 chars), AST nodes (128), nesting depth (24), and evaluation time (500 ms).',
        'All persisted records are validated through Zod schemas and exported Python scripts compile directly from the AST without eval().',
      ],
      dbTitle: 'PostgreSQL Schema Blueprint (db/schema.sql)',
      dbNote:
        'History persists via a localStorage repository sharing the same record contract so a PostgreSQL backend can replace it cleanly.',
      roadmapTitle: '8-Stage Plan Status',
      limitationsTitle: 'Known Limitations',
      limitations: [
        'Browser computations use IEEE 754 double precision; arbitrary-precision mpmath arithmetic is not available in the browser runtime.',
        'Theoretical error bounds estimate M₂ numerically via finite differences rather than symbolic differentiation.',
        'No live Python/FastAPI backend or PostgreSQL connection is active in this browser-only container (db/schema.sql is provided).',
        'At Sobolev m = 5 or large node counts, the linear system condition number κ∞ grows; κ∞ is reported alongside every result.',
        'Finite discrete integral-equation conclusions do not prove continuous-equation uniqueness; stability is verified across N and 2N.',
      ],
      runCmdTitle: 'Run & Test Commands',
      colStage: 'Stage',
      colScope: 'Scope',
      colState: 'Status',
      stateDone: 'Complete',
      statePlanned: 'Planned',
    },
    planned: {
      badge: 'Planned module',
      heading: 'Not Yet Implemented',
      body: 'Per the master prompt, only Stage 1 is implemented right now. No fake data, mock results, or non-functional buttons are shown.',
      scopeTitle: 'Planned Mathematical Scope',
      honestNote:
        'This module will be implemented with verified numerical algorithms and automated tests once its stage is approved.',
      goToStage1: 'Return to Stage 1 Calculator',
    },
    stages: {
      1: {
        title: 'Stage 1',
        scope: 'Scaffold: architecture, safe AST parser, database schema/repository, and single in-browser integral computation.',
      },
      2: {
        title: 'Stage 2',
        scope: 'Classical & modern quadrature (rectangles, Simpson 1/3 & 3/8, Romberg, Clenshaw-Curtis, Gauss-Legendre/Kronrod, adaptive, tanh-sinh, Monte Carlo, Sobol).',
      },
      3: {
        title: 'Stage 3',
        scope: 'Optimal Sobolev module L₂⁽ᵐ⁾(0,1), G(x), F(x), linear weight system, ||ℓ|| norm, Peano kernel, and extremal function.',
      },
      4: {
        title: 'Stage 4',
        scope: 'Error analysis, log-scale convergence plots, time-vs-N curves, PNG/SVG export, and automatic method selection.',
      },
      5: {
        title: 'Stage 5',
        scope: 'Fredholm 2nd-kind integral equations (Nyström, iteration, collocation, Galerkin) and solution-case classification.',
      },
      6: {
        title: 'Stage 6',
        scope: 'Volterra 2nd-kind, 1st-kind (Tikhonov regularization), nonlinear, and singular integral equations.',
      },
      7: {
        title: 'Stage 7',
        scope: 'Database lookup of similar problems and learning-based method ordering trained strictly on verified outcomes.',
      },
      8: {
        title: 'Stage 8',
        scope: 'Report export (PDF/Excel/CSV/LaTeX/Python), final 3-language polish, deployment, README, and API documentation.',
      },
    },
  },

  ru: {
    appName: 'Optimal Quadrature Laboratory',
    stageTag: 'Этапы 1–8 · Полная лаборатория',
    navGroups: {
      active: 'Основные модули',
      planned: 'Анализ и документация',
    },
    nav: {
      home: 'Главная',
      theory: 'Теория',
      classical: 'Классические методы',
      modern: 'Современные методы',
      optimal: 'Оптимальная квадратура',
      sobolev: 'Лаборатория Соболева',
      computational: 'Вычислительная лаб.',
      selection: 'Выбор метода',
      error: 'Анализ ошибок',
      visualization: 'Визуализация',
      equations: 'Интегральные уравнения',
      experiments: 'Эксперименты',
      references: 'Литература',
      documentation: 'Документация',
    },
    themeLight: 'Светлая тема',
    themeDark: 'Тёмная тема',
    openMenu: 'Открыть меню',
    closeMenu: 'Закрыть меню',
    dashboard: {
      heading: 'Научная квадратурная лаборатория',
      subtitle:
        'Определённые интегралы, оптимальные формулы Соболева L₂⁽ᵐ⁾ и интегральные уравнения с безопасным AST-парсером и независимой проверкой.',
      methodsCountLabel: 'Активных методов',
      methodsCountNote: '14 квадратур · 3 весовых · 4 ур.',
      computationsLabel: 'Сохранённых расчётов',
      computationsNote: 'Хранилище браузера (localStorage)',
      spacesLabel: 'Активные пространства',
      spacesNote: 'C²[a,b] и Соболев L₂⁽ᵐ⁾(0,1)',
      testsLabel: 'Проверочные тесты',
      testsNote: 'Парсер, квадратуры, Соболев, уравнения',
      quickTitle: 'Быстрый расчёт',
      quickSubtitle:
        'Введите подынтегральное выражение, пределы и число разбиений N для составной формулы трапеций с проверкой Гаусса-Лежандра (16×64).',
      openCalculator: 'Открыть калькулятор',
      openParserLab: 'Парсер и тесты',
      recentTitle: 'История последних расчётов',
      recentEmpty:
        'Сохранённых расчётов пока нет. Вычислите интеграл и нажмите «Сохранить результат».',
      exportJson: 'Экспорт JSON',
      exportCsv: 'Экспорт CSV',
      clearHistory: 'Очистить историю',
      reopen: 'Открыть',
      deleteRecord: 'Удалить',
      colExpression: 'Выражение',
      colBounds: 'Пределы',
      colMethod: 'Метод',
      colResult: 'Результат',
      colError: 'Практ. ошибка',
      colStatus: 'Статус',
      colActions: 'Действие',
    },
    calc: {
      heading: 'Вычисление определённого интеграла (Классика)',
      subtitle:
        'Составная формула трапеций с безопасным AST-парсером, проверкой разрывов и независимой проверкой Гаусса-Лежандра (16×64).',
      exprLabel: 'Подынтегральная функция f(x)',
      exprPlaceholder: 'Например: exp(x) или 1 / (1 + x^2)',
      lowerLabel: 'Нижний предел a',
      upperLabel: 'Верхний предел b',
      nLabel: 'Число разбиений N (1–10 000)',
      presetLabel: 'Проверенные эталонные примеры',
      presetCustom: 'Своё выражение',
      presetPolyX2: 'Полином: x² [0, 1]',
      presetPolyX5: 'Полином: x⁵ [0, 1]',
      presetExp: 'exp(x) [0, 1]',
      presetSin: 'sin(x) [0, π]',
      presetRational: '1/(1+x²) [0, 1]',
      presetLn: 'ln(1+x²) [0, 1]',
      presetGaussian: 'exp(-x²) [0, 1]',
      presetSingSqrt: '1/√x [0, 1] (особ.)',
      presetSingTan: 'tan(2x) [0, 1] (полюс)',
      computeBtn: 'Вычислить',
      saveBtn: 'Сохранить результат',
      savedFeedback: 'Сохранено в историю',
      formulaPreview: 'Формула LaTeX (не зависит от языка)',
      resultHeading: 'Результат и независимая верификация',
      valueLabel: 'Значение интеграла',
      methodLabel: 'Основной метод',
      methodTrap: 'Составная формула трапеций',
      paramsLabel: 'Параметры',
      stepSizeLabel: 'Шаг h',
      evalPointsLabel: 'Узлы',
      elapsedLabel: 'Время расчёта',
      theoreticalHeading: 'Теоретическая оценка ошибки (отдельно)',
      theoreticalNoteEstimated:
        'Вычислено по численной оценке M₂ = max|f″(x)| центральными разностями. Это численная оценка сверху, а не символьное доказательство.',
      theoreticalNoteUnavailable:
        'Не удалось надёжно оценить вторую производную на данном отрезке.',
      theoreticalNoteZero: 'Нулевой отрезок (a = b), ошибка равна 0.',
      estimatedM2Label: 'Оценка M₂',
      empiricalHeading: 'Практическая ошибка и независимая проверка',
      refMethodLabel: 'Эталонный метод',
      refMethodName: 'Составной Гаусс-Лежандр (16×64)',
      refValueLabel: 'Независимый эталон',
      exactValueLabel: 'Аналитическое значение',
      absErrorLabel: 'Абсолютная ошибка',
      relErrorLabel: 'Относительная ошибка',
      relNearZeroWarn: 'Эталон близок к нулю; относительная ошибка скрыта.',
      statusLabel: 'Статус проверки',
      statusVerified: '✓ Верифицировано',
      statusWarning: '▲ Предупреждение',
      statusUnverified: '○ Не проверено',
      statusFailed: '✕ Отклонено',
      plotTitle: 'График функции и трапеции',
      plotNoteTruncated:
        'Для наглядности отображены 48 равномерных трапеций; расчёт выполнен по полному N.',
      plotLegendCurve: 'Кривая f(x)',
      plotLegendTrap: 'Аппроксимация трапециями',
      showTrapezoids: 'Показать трапеции',
      errorHeading: 'Расчёт отклонён',
      reversedBoundsNote: 'Примечание: b < a, знак интеграла изменён на противоположный.',
      independentNote:
        'Метод не проверяется сам собой: результат трапеций сравнивается с независимым методом Гаусса-Лежандра (16×64) или аналитическим решением.',
      emptyStatePrompt: 'Нажмите «Вычислить», чтобы получить результат.',
    },
    lab: {
      heading: 'Вычислительная лаборатория: AST-парсер и тесты',
      subtitle:
        'Инспектор безопасного AST-парсера (без eval) и исполняемый набор тестов этапа 1.',
      parserTitle: 'Инспектор безопасного AST-парсера',
      parserDesc:
        'Введите выражение для проверки токенов, дерева AST, LaTeX-вывода и ограничений безопасности.',
      testInputLabel: 'Проверяемое выражение',
      allowedVarsLabel: 'Разрешённые переменные',
      parseBtn: 'Разобрать',
      safetySamplesLabel: 'Тесты безопасности:',
      parseValid: '✓ Построено безопасное корректное AST',
      parseRejected: '✕ Отклонено парсером',
      tokensTitle: 'Поток токенов',
      astTitle: 'Дерево AST (JSON)',
      latexTitle: 'Вывод LaTeX',
      metricsNodes: 'Узлы AST',
      metricsDepth: 'Глубина',
      metricsLimit: 'Лимиты',
      metricsEval: 'Значение в точке',
      metricsEvalAt: 'Точка',
      testsTitle: 'Автоматические тесты (Этапы 1–8)',
      testsDesc:
        'Безопасность парсера, приоритет операций, современные квадратуры, Соболев L₂⁽ᵐ⁾, интегральные уравнения и экспорт.',
      runTestsBtn: 'Запустить тесты',
      passedLabel: 'Пройдено',
      failedLabel: 'Ошибок',
      durationLabel: 'Время',
      colTestGroup: 'Группа',
      colTestName: 'Тест',
      colTestDetail: 'Подробности',
      colTestStatus: 'Статус',
    },
    docs: {
      heading: 'Архитектура и документация системы',
      subtitle:
        'Границы модулей, меры безопасности, схема PostgreSQL, команды запуска и известные ограничения.',
      archTitle: 'Архитектура системы',
      archBody:
        'Код разделён на чистые модули: src/core/parser (AST-парсер и LaTeX), src/core/quadrature (14 классич./соврем. + 3 весовых метода), src/core/sobolev (L₂⁽ᵐ⁾), src/core/equations (Фредгольм/Вольтерра), src/core/learning (выбор метода), src/core/storage (Zod), src/core/reports (LaTeX/Python) и src/core/tests.',
      stackTitle: 'Примечание о стеке',
      stackNote:
        'В мастер-промте указаны Python/FastAPI и PostgreSQL. Данная среда работает на Node.js + React + TypeScript + Vite, поэтому расчёты выполняются в браузере на TypeScript, а проект схемы PostgreSQL находится в db/schema.sql.',
      securityTitle: 'Проверенные меры безопасности',
      securityPoints: [
        'Пользовательские выражения никогда не передаются в eval(), new Function() или небезопасный парсер.',
        'Токенизатор и парсер допускают только разрешённые функции, константы и операторы.',
        'Ограничены длина строки (256), число узлов AST (128), глубина (24) и время вычисления (500 мс).',
        'Все сохраняемые записи проходят валидацию Zod, а экспорт Python генерируется из AST без eval().',
      ],
      dbTitle: 'Схема PostgreSQL (db/schema.sql)',
      dbNote:
        'История хранится в localStorage через репозиторий с единым контрактом, готовым к переходу на PostgreSQL.',
      roadmapTitle: 'Статус плана из 8 этапов',
      limitationsTitle: 'Известные ограничения',
      limitations: [
        'Вычисления в браузере выполняются в IEEE 754 double precision; арифметика произвольной точности mpmath недоступна.',
        'Теоретическая оценка ошибки использует численную оценку M₂, а не символьное дифференцирование.',
        'Живой Python/FastAPI backend и подключение к PostgreSQL в этой браузерной среде не активны (есть db/schema.sql).',
        'При Соболеве m = 5 или большом числе узлов число обусловленности κ∞ растёт — оно всегда выводится рядом с результатом.',
        'Вывод по дискретной системе интегрального уравнения не доказывает единственность для непрерывного; проверка идёт на N и 2N.',
      ],
      runCmdTitle: 'Команды запуска и тестирования',
      colStage: 'Этап',
      colScope: 'Содержание',
      colState: 'Статус',
      stateDone: 'Готово',
      statePlanned: 'В плане',
    },
    planned: {
      badge: 'Запланированный модуль',
      heading: 'Раздел ещё не реализован',
      body: 'Согласно мастер-промту, сейчас выполнен только этап 1. Фиктивные данные и неработающие кнопки не отображаются.',
      scopeTitle: 'Запланированный состав',
      honestNote:
        'Модуль будет добавлен с реальными численными алгоритмами и тестами после подтверждения соответствующего этапа.',
      goToStage1: 'Вернуться к калькулятору этапа 1',
    },
    stages: {
      1: {
        title: 'Этап 1',
        scope: 'Каркас: архитектура, безопасный AST-парсер, схема БД/репозиторий и расчёт одного интеграла в браузере.',
      },
      2: {
        title: 'Этап 2',
        scope: 'Классические и современные квадратуры (прямоугольники, Симпсон 1/3 и 3/8, Ромберг, Кленшоу-Кёртис, Гаусс-Лежандр/Кронрод, адаптивный, tanh-sinh, Монте-Карло, Соболь).',
      },
      3: {
        title: 'Этап 3',
        scope: 'Оптимальный модуль Соболева L₂⁽ᵐ⁾(0,1), G(x), F(x), система весов, норма ||ℓ||, ядро Пеано и экстремальная функция.',
      },
      4: {
        title: 'Этап 4',
        scope: 'Анализ ошибок, логарифмические графики сходимости, время-N, экспорт PNG/SVG и автовыбор метода.',
      },
      5: {
        title: 'Этап 5',
        scope: 'Уравнения Фредгольма II рода (Нистрём, итерации, коллокация, Галёркин) и классификация решений.',
      },
      6: {
        title: 'Этап 6',
        scope: 'Уравнения Вольтерры II рода, I рода (регуляризация Тихонова), нелинейные и сингулярные уравнения.',
      },
      7: {
        title: 'Этап 7',
        scope: 'Поиск похожих задач в БД и обучение выбора методов только по верифицированным результатам.',
      },
      8: {
        title: 'Этап 8',
        scope: 'Экспорт отчётов (PDF/Excel/CSV/LaTeX/Python), финализация 3 языков, деплой, README и документация API.',
      },
    },
  },
};
