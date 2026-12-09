import { getNextMonthlyCollateralNumber, getNextMonthlyTaskNumber } from "./object-numbering.js";

const DEMO_BANKS = ["Банк 1", "Банк 2"];
const DEMO_FINANCIAL_GROUP_PARTICIPANTS = ["Лизинг", "Факторинг"];

function getFreshInspectionWorkDefaults(collateralIds = []) {
  return {
    inspectionVisitDate: "",
    inspectionVisitTime: "",
    inspectionPlan: {},
    inspectionActual: {},
    inspectionActualOverrides: {},
    inspectionActualSource: "manual",
    inspectionActualByCollateral: Object.fromEntries(collateralIds.map((id) => [id, { dateTime: "", address: "", executor: "" }])),
    inspectionPlanByCollateral: {},
    inspectionObjectDataModelVersion: 1,
    inspectionResultModelVersion: 3,
    inspectionGeneralResult: { result: "", comment: "" },
    inspectionResolutions: {},
    inspectionExceptions: [],
    inspectionAnswers: {},
    inspectionChecklistComments: {},
    inspectionChecklistDefaultsSuppressed: true,
    fieldInspectionResults: {},
    photoShots: {}
  };
}

function ensureNoCityCollateralApplicationDemoData(data, savedState) {
  const number = "app-1126-019";
  const deletedIds = new Set((Array.isArray(savedState?.deletedApplicationIds) ? savedState.deletedApplicationIds : [])
    .map((value) => String(value || "").trim()));
  if (deletedIds.has(number)) return;

  const collaterals = Array.isArray(data.collaterals) ? data.collaterals : (data.collaterals = []);
  const applications = Array.isArray(data.applications) ? data.applications : (data.applications = []);
  const createdAt = "2026-11-28";
  const clientName = "ООО СибТрансСервис";
  const clientInn = "540 816 2046";
  const pledgeContract = { number: "ZL-26/419-1", date: "2026-10-15" };
  const collateralSpecs = [
    { id: "COL-DEMO-NOCITY-001", profileIdentifier: "54:35:074010:9811", name: "Складской корпус № 4", area: "1 240", marketValue: 89500000, pledgeValue: 67125000 },
    { id: "COL-DEMO-NOCITY-002", profileIdentifier: "54:35:074010:9812", name: "Производственный корпус № 2", area: "860", marketValue: 72400000, pledgeValue: 54300000 },
    { id: "COL-DEMO-NOCITY-003", profileIdentifier: "54:35:074010:9813", name: "Склад готовой продукции", area: "2 110", marketValue: 118000000, pledgeValue: 88500000 },
    {
      id: "COL-DEMO-MIXED-ADDRESS-001",
      profileIdentifier: "54:35:074010:9821",
      name: "Административно-складской корпус № 3",
      area: "1 560",
      marketValue: 102000000,
      pledgeValue: 76500000,
      region: "Новосибирская область",
      city: "Новосибирск",
      address: "Новосибирская область, г. Новосибирск, ул. Станционная, 18",
      addressFields: { "Субъект РФ": "Новосибирская область", "Город": "Новосибирск", "Улица": "ул. Станционная", "Дом": "18" }
    },
    {
      id: "COL-DEMO-MIXED-ADDRESS-002",
      profileIdentifier: "54:35:074010:9822",
      name: "Ремонтно-механическая мастерская",
      area: "740",
      marketValue: 63800000,
      pledgeValue: 47850000,
      region: "Новосибирская область",
      city: "Новосибирск",
      address: "Новосибирская область, г. Новосибирск, ул. Станционная, 18, корпус 2",
      addressFields: { "Субъект РФ": "Новосибирская область", "Город": "Новосибирск", "Улица": "ул. Станционная", "Дом": "18", "Корпус": "2" }
    }
  ];

  collateralSpecs.forEach((spec) => {
    if (collaterals.some((item) => item.id === spec.id)) return;
    const suzNumber = getNextMonthlyCollateralNumber(collaterals, createdAt);
    collaterals.push({
      id: spec.id,
      suzNumber,
      createdAt,
      updatedAt: `${createdAt} 10:00`,
      type: "Объекты недвижимости",
      description: `${spec.name}, площадь ${spec.area} кв. м`,
      clientName,
      clientId: clientInn,
      clientType: "ЮЛ",
      profileIdentifierType: "Кадастровый номер",
      profileIdentifier: spec.profileIdentifier,
      address: spec.address || "",
      region: spec.region || "",
      city: spec.city || "",
      addressFields: spec.addressFields || { "Субъект РФ": "", "Город": "", "Улица": "", "Дом": "" },
      fields: {
        "Подвид залога": "Здания",
        "Кадастровый номер": spec.profileIdentifier,
        "Площадь, кв. м": spec.area
      },
      marketValue: spec.marketValue,
      pledgeValue: spec.pledgeValue,
      allocatedValue: spec.pledgeValue,
      status: "В залоге",
      pledgors: [{ share: "100%", name: clientName, idn: clientInn, role: "Залогодатель", check: "Проверен" }],
      evaluations: [{ date: "2026-10-30", appraiser: "ООО Центр оценки", market: spec.marketValue, pledge: spec.pledgeValue, method: "Сравнительный", status: "Действует" }],
      pledgeContracts: [{ ...pledgeContract }],
      encumbrances: [{ ...pledgeContract, type: "Ипотека", amount: spec.pledgeValue, status: "Зарегистрировано" }],
      documents: [{ name: `Выписка ЕГРН ${spec.profileIdentifier}.pdf`, type: "Право", required: true, status: "Получен", date: "2026-10-30" }]
    });
  });

  const collateralIds = collateralSpecs.map((item) => item.id);
  const taskSpecs = [
    {
      id: "s-1126-0019",
      collateralIds: collateralIds.slice(0, 3),
      title: "Осмотреть недвижимость ООО СибТрансСервис: адрес не указан",
      assignmentComment: "Провести осмотр трех объектов недвижимости. Адреса и город в карточках залога не заполнены; уточнить местонахождение до выезда.",
      locationLabel: "Без указанного города"
    },
    {
      id: "s-1126-0020",
      collateralIds: collateralIds.slice(3),
      title: "Осмотреть недвижимость ООО СибТрансСервис в Новосибирске",
      assignmentComment: "Провести осмотр двух объектов недвижимости по адресу: Новосибирская область, г. Новосибирск, ул. Станционная, 18.",
      locationLabel: "Новосибирск"
    }
  ];
  const tasks = Array.isArray(data.tasks) ? data.tasks : (data.tasks = []);
  const template = tasks.find((task) => task.type === "Первичный осмотр");
  const taskIds = [];
  if (template) {
    taskSpecs.forEach((spec, index) => {
      const fixtureKey = `demo-${number}-${spec.id}`;
      let task = tasks.find((item) => item.demoFixtureKey === fixtureKey)
        || tasks.find((item) => item.id === spec.id
          && item.applicationId === number
          && JSON.stringify(item.collateralIds || []) === JSON.stringify(spec.collateralIds));
      if (!task) {
        task = JSON.parse(JSON.stringify(template));
        const id = tasks.some((item) => item.id === spec.id)
          ? getNextMonthlyTaskNumber("Первичный осмотр", tasks, `${createdAt} 10:00`)
          : spec.id;
        Object.assign(task, {
          id,
          demoFixtureKey: fixtureKey,
          type: "Первичный осмотр",
          inspectionFormat: "Физический осмотр",
          title: spec.title,
          collateralId: spec.collateralIds[0],
          collateralIds: [...spec.collateralIds],
          applicationId: number,
          applicationNumber: number,
          parentTaskId: "",
          contractId: "",
          contractNumber: "CR-26/419",
          contractDate: "2026-10-15",
          client: clientName,
          clientInn,
          initiatorSegment: "Корпоративный бизнес",
          author: "Мария Петрова",
          assignee: "Елена Морозова",
          status: "Назначена",
          dueDate: "2026-12-10",
          createdAt: `${createdAt} 10:${index ? "15" : "00"}`,
          sla: "В срок",
          priority: "Средний",
          source: "Заявка",
          applicationSource: "Ручное создание",
          createdFromApplicationAutomatically: false,
          assignmentComment: spec.assignmentComment,
          ...getFreshInspectionWorkDefaults(spec.collateralIds),
          route: ["Заявка", "Верификатор", "Исполнитель", "Руководитель"],
          result: `Осмотреть ${spec.collateralIds.length} объектов недвижимости. Группа: ${spec.locationLabel}, залогодатель ${clientName}.`,
          history: [{
            date: `${createdAt} 10:${index ? "15" : "00"}`,
            user: "Мария Петрова",
            action: "Создание задачи",
            status: "Назначена",
            oldValue: "-",
            newValue: "Назначена",
            comment: `Задача создана верификатором из заявки ${number} по группе объектов: ${spec.locationLabel}.`
          }]
        });
        delete task.screenshotFixtureKey;
        tasks.push(task);
      }
      taskIds.push(task.id);
    });
  }

  const applicationDefaults = {
    id: number,
    number,
    createdAt: `${createdAt} 09:15`,
    source: "Ручное создание",
    applicationType: "Оценка залога",
    applicationSubtype: "Первоначальная оценка",
    applicationPurpose: "Новый кредит / новая сделка",
    initiator: "Анна Кузнецова",
    initiatorSegment: "Корпоративный бизнес",
    verifier: "Мария Петрова",
    bank: "Банк 1",
    financialGroupParticipant: "Лизинг",
    clientName,
    participantName: clientName,
    participantInn: clientInn,
    newCredit: true,
    creditProgram: "Корпоративный оборотный кредит",
    creditAmount: 240000000,
    creditCurrency: "RUB",
    creditTermMonths: 36,
    status: "В работе",
    decisionStatus: "Верификатор создал задачи осмотра по группам объектов",
    comment: "Проверить объекты недвижимости ООО СибТрансСервис: часть карточек без адреса, часть — с адресом в Новосибирске.",
    contractId: "CTR-26/419",
    contractIds: ["CTR-26/419"],
    deals: [{
      clientName,
      inn: clientInn,
      contractId: "CTR-26/419",
      contractNumber: "CR-26/419",
      contractDate: "2026-10-15",
      product: "Кредит",
      limit: 240000000,
      currency: "RUB",
      includedInApplication: true,
      collateralIds,
      pledgeContractLinks: [{ ...pledgeContract, collateralIds: [...collateralIds] }]
    }],
    collateralIds,
    taskIds,
    documents: []
  };

  let application = applications.find((item) => item.id === number || item.number === number);
  if (!application) {
    application = applicationDefaults;
    applications.push(application);
  } else {
    application.collateralIds = [...new Set([...(application.collateralIds || []), ...collateralIds])];
    application.taskIds = [...new Set([...(application.taskIds || []), ...taskIds])];
    application.contractId = application.contractId || "CTR-26/419";
    application.contractIds = [...new Set([...(application.contractIds || []), "CTR-26/419"])];
    if (application.status === "Новая") application.status = "В работе";
    if (application.decisionStatus === "Ожидает проверки верификатором") {
      application.decisionStatus = applicationDefaults.decisionStatus;
    }
    if (String(application.comment || "").includes("В карточках объектов город не заполнен.")) {
      application.comment = applicationDefaults.comment;
    }
    if (!application.verifier) application.verifier = applicationDefaults.verifier;
    application.deals = Array.isArray(application.deals) && application.deals.length ? application.deals : applicationDefaults.deals;
    Object.assign(application.deals[0], {
      contractId: application.deals[0].contractId || "CTR-26/419",
      contractNumber: application.deals[0].contractNumber || "CR-26/419",
      contractDate: application.deals[0].contractDate || "2026-10-15",
      includedInApplication: true
    });
    application.deals[0].collateralIds = [...new Set([...(application.deals[0].collateralIds || []), ...collateralIds])];
    const pledgeLinks = application.deals[0].pledgeContractLinks || (application.deals[0].pledgeContractLinks = []);
    const existingPledgeLink = pledgeLinks.find((link) => link.number === pledgeContract.number && link.date === pledgeContract.date);
    if (existingPledgeLink) {
      existingPledgeLink.collateralIds = [...new Set([...(existingPledgeLink.collateralIds || []), ...collateralIds])];
    } else {
      pledgeLinks.push(...applicationDefaults.deals[0].pledgeContractLinks);
    }
  }
}

function ensureCompletedApplicationDemoData(data) {
  const number = "app-1126-015";
  if ((data.applications || []).some((item) => item.id === number || item.number === number)) return;

  const collateralGroups = [
    { taskId: "s-1126-0015", collateralIds: ["COL-040", "COL-041"], title: "Осмотр автомобилей ООО Столичный Девелопмент", result: "Положительный", comment: "VIN, регистрационные документы и комплектность автомобилей сверены. Замечаний не выявлено.", conclusion: "Оба автомобиля подтверждены как предмет залога.", assignee: "Павел Смирнов", date: "2026-11-21", address: "Москва, ул. Дорожная, автопарк 4" },
    { taskId: "s-1126-0016", collateralIds: ["COL-045", "COL-046"], title: "Осмотр объектов недвижимости по договору MX-26/405", result: "Положительный", comment: "Объекты осмотрены. По квартире COL-046 зафиксировано расхождение площади с представленной выпиской.", conclusion: "Объекты идентифицированы; по COL-046 требуется актуализировать сведения о площади.", assignee: "Мария Петрова", date: "2026-11-22", address: "Москва, адреса объектов по карточкам залога" },
    { taskId: "s-1126-0017", collateralIds: ["COL-048", "COL-049"], title: "Осмотр оборудования ООО Столичный Девелопмент", result: "Положительный", comment: "Оборудование на площадке БЦ Сокол осмотрено. По объекту COL-049 доступ на площадку не предоставлен; причина и дальнейшие действия зафиксированы.", conclusion: "COL-048 подтвержден. Для завершения проверки COL-049 необходимо согласовать повторный доступ.", assignee: "Елена Морозова", date: "2026-11-23", address: "Москва, технические площадки залогодателя" }
  ];
  const template = (data.tasks || []).find((task) => task.type === "Первичный осмотр");
  const collateralById = new Map((data.collaterals || []).map((item) => [item.id, item]));
  if (!template || collateralGroups.some((group) => group.collateralIds.some((id) => !collateralById.has(id)))) return;

  const tasks = collateralGroups.map((group, index) => {
    const task = JSON.parse(JSON.stringify(template));
    const completedAt = `${group.date} 16:${index ? "20" : "00"}`;
    const taskComment = `${group.comment}${group.conclusion}`;
    task.id = group.taskId;
    delete task.screenshotFixtureKey;
    task.type = "Первичный осмотр";
    task.title = group.title;
    task.collateralId = group.collateralIds[0];
    task.collateralIds = [...group.collateralIds];
    task.applicationId = number;
    task.applicationNumber = number;
    task.parentTaskId = "";
    task.contractId = "CTR-2026-0405";
    task.contractNumber = "MX-26/405";
    task.client = "ООО Столичный Девелопмент";
    task.clientInn = "770 821 0047";
    task.initiatorSegment = "Корпоративный бизнес";
    task.author = "Анна Кузнецова";
    task.assignee = group.assignee;
    task.status = "Завершена";
    task.createdAt = `2026-11-${String(18 + index).padStart(2, "0")} 09:00`;
    task.dueDate = group.date;
    task.completedAt = completedAt;
    task.sla = "В срок";
    task.priority = "Средний";
    task.source = "Заявка";
    task.applicationSource = "Ручное создание";
    task.createdFromApplicationAutomatically = true;
    task.assignmentComment = `Провести осмотр группы объектов по договору залога MX-26/405. ${group.title}.`;
    task.inspectionFormat = "Физический осмотр";
    task.inspectionVisitMethod = "Сотрудник банка (регионы)";
    task.inspectionVisitDate = group.date;
    task.inspectionVisitTime = "10:00";
    task.inspectionGeneralResult = { result: group.result, comment: group.comment };
    task.inspectionResolutions = {};
    if (index === 1) {
      task.inspectionResolutions["COL-046"] = {
        individualResult: true,
        resolutionResult: "Условно-положительный",
        markers: ["несоответствие площади/адреса"],
        resultComment: "Площадь объекта требует сверки с актуальной выпиской ЕГРН."
      };
    }
    if (index === 2) {
      task.inspectionResolutions["COL-049"] = {
        individualResult: true,
        resolutionResult: "Осмотр не проведен",
        markers: [],
        resultComment: "Доступ на площадку не предоставлен. Требуется согласовать повторный осмотр."
      };
    }
    task.inspectionActual = {
      dateTime: `${group.date}T10:00`,
      address: group.address,
      executor: group.assignee
    };
    task.inspectionActualSource = "manual";
    task.expertDocumentDate = group.date;
    task.expertComment = group.comment;
    task.expertConclusion = group.conclusion;
    task.result = taskComment;
    task.documents = [
      {
        title: "Экспертное заключение по задаче",
        name: `Акт осмотра ${group.taskId}.pdf`,
        category: "expertConclusion",
        target: "task",
        status: "Сформирован",
        documentDate: group.date,
        date: group.date,
        author: group.assignee,
        content: [group.comment, group.conclusion]
      }
    ];
    task.history = [
      { date: completedAt, user: group.assignee, action: "Завершение задачи", status: "Завершена", oldValue: "В работе", newValue: "Завершена", comment: group.conclusion },
      { date: `${group.date} 15:30`, user: group.assignee, action: "Успешное формирование заключения", status: "В работе", oldValue: "-", newValue: `Акт осмотра ${group.taskId}.pdf`, comment: "Заключение сформировано и приложено к задаче." },
      { date: task.createdAt, user: task.author, action: "Создание задачи", status: "Назначена", oldValue: "-", newValue: "Назначена", comment: "Задача создана автоматически из заявки." }
    ];
    return task;
  });

  data.tasks.push(...tasks);
  data.applications.push({
    id: number,
    number,
    createdAt: "2026-11-17 08:45",
    completedAt: "2026-11-23 16:20",
    source: "Ручное создание",
    applicationType: "Осмотр имущества",
    applicationSubtype: "Первоначальный осмотр",
    applicationPurpose: "Проверка предмета залога",
    initiator: "Анна Кузнецова",
    initiatorSegment: "Корпоративный бизнес",
    bank: "Банк 1",
    financialGroupParticipant: "Лизинг",
    clientName: "ООО Столичный Девелопмент",
    participantName: "ООО Столичный Девелопмент",
    participantInn: "770 821 0047",
    product: "Кредитная линия под смешанное обеспечение",
    limit: 7200000000,
    currency: "RUB",
    status: "Завершена",
    decisionStatus: "Положительное решение",
    comment: "Осмотреть автомобили, недвижимость и оборудование по договору MX-26/405. Все связанные задачи завершены; результаты и заключения доступны в списке задач.",
    contractId: "CTR-2026-0405",
    contractIds: ["CTR-2026-0405"],
    deals: [{
      clientName: "ООО Столичный Девелопмент",
      inn: "770 821 0047",
      contractId: "CTR-2026-0405",
      contractNumber: "MX-26/405",
      contractDate: "2026-10-15",
      product: "Кредитная линия под смешанное обеспечение",
      limit: 7200000000,
      currency: "RUB",
      collateralIds: collateralGroups.flatMap((group) => group.collateralIds),
      pledgeContractLinks: []
    }],
    collateralIds: collateralGroups.flatMap((group) => group.collateralIds),
    taskIds: tasks.map((task) => task.id),
    documents: []
  });
}

function ensureInspectionFromValuationDemoData(data) {
  const taskId = "s-1126-0018";
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  if (tasks.some((task) => task.id === taskId || task.title === "Осмотреть складской комплекс после переоценки")) return;

  const parent = tasks.find((task) => task.id === "c-1126-0001" && /переоцен/i.test(String(task.type || "")));
  const application = (data.applications || []).find((item) => item.id === parent?.applicationId);
  const template = tasks.find((task) => task.type === "Первичный осмотр");
  const collateralIds = parent?.collateralIds?.length ? [...parent.collateralIds] : [parent?.collateralId].filter(Boolean);
  if (!parent || !application || !template || !collateralIds.length) return;

  const task = JSON.parse(JSON.stringify(template));
  Object.assign(task, {
    id: taskId,
    type: "Первичный осмотр",
    title: "Осмотреть складской комплекс после переоценки",
    collateralId: collateralIds[0],
    collateralIds,
    applicationId: application.id,
    applicationNumber: application.number || application.id,
    parentTaskId: parent.id,
    contractId: parent.contractId || "",
    contractNumber: parent.contractNumber || "",
    client: parent.client || application.clientName || "",
    clientInn: parent.clientInn || application.participantInn || "",
    initiatorSegment: application.initiatorSegment || parent.initiatorSegment || "",
    author: parent.author || application.initiator || "Анна Кузнецова",
    assignee: "Мария Петрова",
    status: "Назначена",
    dueDate: "2026-11-28",
    createdAt: "2026-11-24 09:20",
    source: "Задача",
    applicationSource: application.source || "",
    createdFromApplicationAutomatically: false,
    assignmentComment: "После переоценки требуется подтвердить фактическое состояние складского комплекса и соответствие характеристик данным карточки залога.",
    inspectionFormat: "Физический осмотр",
    inspectionVisitMethod: "Мобильный оценщик (МО)",
    ...getFreshInspectionWorkDefaults(collateralIds),
    result: "Осмотреть корпус и прилегающую территорию, сверить кадастровый номер и площадь с актуальными документами, зафиксировать техническое состояние.",
    history: [{
      date: "2026-11-24 09:20",
      user: parent.author || application.initiator || "Анна Кузнецова",
      action: "Создание задачи",
      status: "Назначена",
      oldValue: "-",
      newValue: "Назначена",
      comment: `Задача на осмотр создана из задачи оценки ${parent.id} по той же заявке и объекту залога.`
    }],
    documents: [
      { name: "Актуальный технический план складского комплекса.pdf", target: "task", date: "2026-11-24", author: parent.author || "Анна Кузнецова" },
      { name: "Фотофиксация объекта после переоценки.zip", target: "task", date: "2026-11-24", author: parent.author || "Анна Кузнецова" }
    ]
  });
  delete task.screenshotFixtureKey;
  tasks.push(task);
  application.taskIds = [...new Set([...(application.taskIds || []), taskId])];
}

function ensureInspectionShowcaseExamples(data, savedState) {
  const applicationId = "app-1226-001";
  const deletedIds = new Set((Array.isArray(savedState?.deletedApplicationIds) ? savedState.deletedApplicationIds : [])
    .map((value) => String(value || "").trim()));
  if (deletedIds.has(applicationId)) return;

  const applications = Array.isArray(data.applications) ? data.applications : (data.applications = []);
  const tasks = Array.isArray(data.tasks) ? data.tasks : (data.tasks = []);
  const collaterals = Array.isArray(data.collaterals) ? data.collaterals : (data.collaterals = []);
  const createdAt = "2026-12-01";
  const dateTime = "2026-12-01 09:00";
  const clientName = "ООО СибТрансСервис";
  const clientInn = "540 812 3456";
  const creditProgram = "Корпоративный оборотный кредит";
  const creditAmount = 45000000;
  const equipmentPledgor = { name: "ООО СибМашКомплект", idn: "540 789 1205", role: "Залогодатель", share: "100%", subjectType: "ЮЛ" };
  const vehiclePledgor = { name: "ООО ТрансАвтоСибирь", idn: "540 976 5431", role: "Залогодатель", share: "100%", subjectType: "ЮЛ" };
  const groups = [
    {
      taskId: "s-1226-0001",
      type: "Оборудование",
      pledgor: equipmentPledgor,
      address: "Новосибирская область, г. Новосибирск, ул. Станционная, 30а, производственная площадка",
      contract: { number: "ZL-26/801-E", date: "2026-11-25" },
      method: "Выездной сотрудник",
      assignee: "Дмитрий Орлов",
      dueDate: "2026-12-04",
      taskTitle: "Осмотреть производственное оборудование ООО СибМашКомплект",
      items: [
        { name: "Токарный станок 16К20", inventory: "SM-NSK-001", serial: "16K20-21-8041", year: 2021, maker: "СибМашКомплект", market: 4800000, pledge: 3600000 },
        { name: "Обрабатывающий центр DMG MORI CMX 600 V", inventory: "SM-NSK-002", serial: "CMX600-20-1827", year: 2020, maker: "DMG MORI", market: 18700000, pledge: 14000000 },
        { name: "Винтовой компрессор Atlas Copco GA75", inventory: "SM-NSK-003", serial: "GA75-22-99214", year: 2022, maker: "Atlas Copco", market: 6900000, pledge: 5100000 },
        { name: "Лазерный станок Bodor P3015", inventory: "SM-NSK-004", serial: "P3015-23-7146", year: 2023, maker: "Bodor", market: 22400000, pledge: 16800000 },
        { name: "Вилочный погрузчик Toyota 8FG25", inventory: "SM-NSK-005", serial: "8FG25-21-5078", year: 2021, maker: "Toyota", market: 3150000, pledge: 2350000 }
      ]
    },
    {
      taskId: "s-1226-0002",
      type: "Автотранспорт",
      pledgor: vehiclePledgor,
      address: "Новосибирская область, г. Новосибирск, ул. Петухова, 69, автопарк",
      contract: { number: "ZL-26/801-T", date: "2026-11-26" },
      method: "Мобильный оценщик (МО)",
      assignee: "Елена Морозова",
      dueDate: "2026-12-05",
      taskTitle: "Осмотреть автопарк ООО ТрансАвтоСибирь",
      items: [
        { name: "ГАЗель NEXT A21R32", year: 2023, vin: "X96A21R32P0047111", plate: "А 721 ВК 154", mileage: 42600, market: 4200000, pledge: 3150000 },
        { name: "ГАЗель NEXT A21R32", year: 2022, vin: "X96A21R32N0047112", plate: "А 722 ВК 154", mileage: 68300, market: 3850000, pledge: 2890000 },
        { name: "ГАЗон NEXT C41R13", year: 2021, vin: "X96C41R13M0047113", plate: "А 723 ВК 154", mileage: 112400, market: 5100000, pledge: 3825000 },
        { name: "КАМАЗ 54901-K5", year: 2022, vin: "XTC5490K5N0047114", plate: "А 724 ВК 154", mileage: 198000, market: 8900000, pledge: 6675000 },
        { name: "КАМАЗ 65115", year: 2020, vin: "XTC65115LM0047115", plate: "А 725 ВК 154", mileage: 246000, market: 6400000, pledge: 4800000 },
        { name: "ГАЗель NEXT A31R32", year: 2023, vin: "X96A31R32P0047116", plate: "А 726 ВК 154", mileage: 39100, market: 4550000, pledge: 3410000 },
        { name: "ГАЗель NEXT A21R32", year: 2021, vin: "X96A21R32M0047117", plate: "А 727 ВК 154", mileage: 137500, market: 3300000, pledge: 2475000 },
        { name: "КАМАЗ 65117", year: 2022, vin: "XTC65117NN0047118", plate: "А 728 ВК 154", mileage: 175200, market: 7250000, pledge: 5437500 },
        { name: "ГАЗон NEXT C41R13", year: 2020, vin: "X96C41R13L0047119", plate: "А 729 ВК 154", mileage: 281000, market: 2950000, pledge: 2212500 },
        { name: "ГАЗель NEXT A21R32", year: 2022, vin: "X96A21R32N0047120", plate: "А 730 ВК 154", mileage: 74500, market: 3980000, pledge: 2985000 }
      ]
    }
  ];

  const allCollateralIds = [];
  const groupCollateralIds = new Map();
  groups.forEach((group, groupIndex) => {
    const ids = group.items.map((item, index) => {
      const collateralId = `COL-DEMO-INSPECTION-${group.type === "Оборудование" ? "EQ" : "VEH"}-${String(index + 1).padStart(3, "0")}`;
      allCollateralIds.push(collateralId);
      if (collaterals.some((collateral) => collateral.id === collateralId)) return collateralId;

      const suzNumber = getNextMonthlyCollateralNumber(collaterals, createdAt);
      const marketValue = item.market;
      const pledgeValue = item.pledge;
      const isEquipment = group.type === "Оборудование";
      const fields = isEquipment ? {
        "Подвид залога": "Машины и оборудование",
        "Инвентарный номер": item.inventory,
        "Заводской номер": item.serial,
        "Серийный номер": item.serial,
        "Производитель": item.maker,
        "Год выпуска": String(item.year),
        "Местонахождение": group.address,
        "Техническое состояние": "Исправен"
      } : {
        "Подвид залога": "Залог автотранспортного средства категории В",
        "VIN": item.vin,
        "Идентификационный номер транспортного средства (VIN)": item.vin,
        "Госномер": item.plate,
        "Марка/модель": item.name,
        "Год выпуска": String(item.year),
        "Пробег": `${item.mileage.toLocaleString("ru-RU")} км`,
        "Состояние": "Исправен",
        "Место хранения": "Автопарк в Новосибирске"
      };
      const pledgeContract = { ...group.contract };
      collaterals.push({
        id: collateralId,
        suzNumber,
        createdAt,
        updatedAt: `${createdAt} 09:00`,
        type: group.type,
        name: isEquipment ? `${item.name}, инв. № ${item.inventory}` : `${item.name}, ${item.year} г., гос. номер ${item.plate}`,
        description: isEquipment ? `${item.name}, ${item.year} г. выпуска, заводской № ${item.serial}` : `${item.name}, ${item.year} г., VIN ${item.vin}`,
        profileIdentifierType: isEquipment ? "Инвентарный номер" : "VIN",
        profileIdentifier: isEquipment ? item.inventory : item.vin,
        clientName,
        clientId: clientInn,
        clientType: "ЮЛ",
        gsz: group.pledgor.name,
        region: "Новосибирская область",
        city: "Новосибирск",
        address: group.address,
        addressFields: {
          "Субъект РФ": "Новосибирская область",
          "Город": "Новосибирск",
          "Улица": isEquipment ? "ул. Станционная" : "ул. Петухова",
          "Дом": isEquipment ? "30а" : "69",
          "Адрес в неструктурированном виде": group.address
        },
        contractNumber: group.contract.number,
        contractDate: group.contract.date,
        marketValue,
        pledgeValue,
        allocatedValue: pledgeValue,
        appraisalStatus: "Действует",
        appraisalDue: "2027-11-25",
        status: "В залоге",
        source: "Ручной ввод",
        riskScore: 14 + index * 3 + groupIndex * 5,
        riskState: "Хорошее",
        fields,
        pledgors: [{ ...group.pledgor, check: "Проверен" }],
        evaluations: [{ date: "2026-11-25", appraiser: "ООО Центр оценки", market: marketValue, pledge: pledgeValue, method: "Сравнительный", status: "Действует" }],
        pledgeContracts: [pledgeContract],
        encumbrances: [{ ...pledgeContract, type: "Залог", amount: pledgeValue, status: "Зарегистрировано" }],
        monitoring: { lastInspection: "Не проводился", inspector: "Не назначен", condition: "Ожидает первичного осмотра", nextInspection: "2026-12-05", periodicity: "Однократно", completed: false, schedule: [] },
        insurance: { company: "Ингосстрах", policy: `${isEquipment ? "EQ" : "AUTO"}-26-801-${String(index + 1).padStart(3, "0")}`, from: "2026-11-25", to: "2027-11-24", amount: pledgeValue, premiumStatus: "Оплачена", source: "АБС" },
        documents: [{ name: isEquipment ? `Паспорт оборудования ${item.inventory}.pdf` : `СТС ${item.plate}.pdf`, type: "Право", required: true, status: "Получен", date: "2026-11-25" }]
      });
      return collateralId;
    });
    groupCollateralIds.set(group.taskId, ids);
  });

  const taskTemplate = tasks.find((task) => task.type === "Первичный осмотр");
  if (!taskTemplate) return;
  const tasksForApplication = groups.map((group) => {
    const collateralIds = groupCollateralIds.get(group.taskId) || [];
    const existing = tasks.find((task) => task.id === group.taskId);
    if (existing) return existing;
    const task = JSON.parse(JSON.stringify(taskTemplate));
    Object.assign(task, {
      id: group.taskId,
      type: "Первичный осмотр",
      title: group.taskTitle,
      collateralId: collateralIds[0] || "",
      collateralIds,
      applicationId,
      applicationNumber: applicationId,
      parentTaskId: "",
      contractId: "",
      contractNumber: "CR-26/801",
      client: clientName,
      clientInn,
      initiatorSegment: "Корпоративный бизнес",
      author: "Мария Петрова",
      assignee: group.assignee,
      status: "Назначена",
      dueDate: group.dueDate,
      createdAt: `${dateTime}:${group.taskId.endsWith("0001") ? "00" : "30"}`,
      source: "Заявка",
      applicationSource: "Ручное создание",
      createdFromApplicationAutomatically: false,
      assignmentComment: group.type === "Оборудование"
        ? "Задача создана верификатором из заявки на оценку. Осмотреть пять единиц оборудования, сверить инвентарные и заводские номера, комплектность и техническое состояние."
        : "Задача создана верификатором из заявки на оценку. Осмотреть десять транспортных средств, сверить VIN, регистрационные документы, пробег и техническое состояние.",
      inspectionFormat: "Физический осмотр",
      inspectionVisitMethod: group.method,
      ...getFreshInspectionWorkDefaults(collateralIds),
      route: ["Заявка", "Верификатор", "Исполнитель", "Руководитель"],
      result: `Выполнить физический осмотр ${collateralIds.length} объектов по адресу: ${group.address}.`,
      history: [{
        date: `${dateTime}:${group.taskId.endsWith("0001") ? "00" : "30"}`,
        user: "Мария Петрова",
        action: "Создание задачи",
        status: "Назначена",
        oldValue: "-",
        newValue: "Назначена",
        comment: `Задача создана верификатором Марией Петровой из заявки на оценку ${applicationId}.`
      }]
    });
    delete task.screenshotFixtureKey;
    tasks.push(task);
    return task;
  });

  const applicationDefaults = {
    id: applicationId,
    number: applicationId,
    createdAt: `${dateTime}:00`,
    source: "Ручное создание",
    applicationType: "Оценка залога",
    applicationSubtype: "Первоначальная оценка",
    applicationPurpose: "Новый кредит / новая сделка",
    initiator: "Анна Кузнецова",
    initiatorSegment: "Корпоративный бизнес",
    verifier: "Мария Петрова",
    bank: "Банк 1",
    financialGroupParticipant: "Лизинг",
    clientName,
    participantName: clientName,
    participantInn: clientInn,
    newCredit: true,
    creditProgram,
    creditAmount,
    creditCurrency: "RUB",
    creditTermMonths: 36,
    status: "В работе",
    decisionStatus: "Ожидается заключение по объектам залога",
    comment: "Верификатор сформировал отдельные задачи осмотра оборудования и транспортных средств перед созданием задач оценки.",
    product: "Корпоративный кредит",
    limit: 45000000,
    currency: "RUB",
    contractId: "",
    contractIds: [],
    deals: [{
      clientName,
      inn: clientInn,
      contractId: "",
      contractNumber: "CR-26/801",
      contractDate: "2026-11-20",
      product: "Корпоративный кредит",
      limit: 45000000,
      currency: "RUB",
      collateralIds: allCollateralIds,
      pledgeContractLinks: groups.map((group) => ({
        number: group.contract.number,
        date: group.contract.date,
        collateralIds: [...(groupCollateralIds.get(group.taskId) || [])]
      }))
    }],
    collateralIds: allCollateralIds,
    taskIds: tasksForApplication.map((task) => task.id),
    documents: []
  };
  let application = applications.find((item) => item.id === applicationId || item.number === applicationId);
  if (!application) {
    application = applicationDefaults;
    applications.push(application);
  } else {
    Object.assign(application, {
      applicationType: "Оценка залога",
      applicationSubtype: application.applicationSubtype || applicationDefaults.applicationSubtype,
      status: application.status || "В работе",
      newCredit: true,
      creditProgram,
      creditAmount,
      creditCurrency: "RUB",
      creditTermMonths: 36,
      verifier: "Мария Петрова",
      bank: application.bank || applicationDefaults.bank,
      financialGroupParticipant: application.financialGroupParticipant || applicationDefaults.financialGroupParticipant,
      collateralIds: [...new Set([...(application.collateralIds || []), ...allCollateralIds])],
      taskIds: [...new Set([...(application.taskIds || []), ...tasksForApplication.map((task) => task.id)])]
    });
    if (!Array.isArray(application.deals) || !application.deals.length) application.deals = applicationDefaults.deals;
    else {
      application.deals[0].collateralIds = [...new Set([...(application.deals[0].collateralIds || []), ...allCollateralIds])];
      application.deals[0].pledgeContractLinks = [
        ...(application.deals[0].pledgeContractLinks || []),
        ...applicationDefaults.deals[0].pledgeContractLinks.filter((link) => !(application.deals[0].pledgeContractLinks || []).some((existing) => existing.number === link.number))
      ];
    }
  }
}

function ensureNewCreditValuationDemoData(data, { suppressFixtureTask = false } = {}) {
  const applicationId = "app-1126-016";
  const taskId = "c-1126-0007";
  const applications = Array.isArray(data.applications) ? data.applications : [];
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const existingApplicationIndex = applications.findIndex((application) => application.id === applicationId || application.number === applicationId);
  const existingTaskIndex = tasks.findIndex((task) => task.id === taskId);
  const existingApplication = existingApplicationIndex >= 0 ? applications[existingApplicationIndex] : {};
  const existingTask = existingTaskIndex >= 0 ? tasks[existingTaskIndex] : {};

  const sourceApplication = applications.find((application) => application.id === "app-1126-004");
  const sourceTask = tasks.find((task) => task.id === "c-1126-0001");
  if (!sourceApplication || !sourceTask) return;

  const collateralIds = [...(sourceTask.collateralIds || [sourceTask.collateralId].filter(Boolean))];
  const creditProgram = "Корпоративный оборотный кредит";
  const applicationDefaults = {
    ...JSON.parse(JSON.stringify(sourceApplication)),
    id: applicationId,
    number: applicationId,
    createdAt: "2026-11-27 10:00",
    applicationType: "Оценка залога",
    applicationSubtype: "Первоначальная оценка",
    applicationPurpose: "Новый кредит / новая сделка",
    initiator: "Анна Кузнецова",
    initiatorSegment: "Корпоративный бизнес",
    clientName: sourceApplication.clientName,
    participantName: sourceApplication.clientName,
    participantInn: sourceApplication.participantInn,
    product: "Кредит",
    limit: 1850000000,
    currency: "RUB",
    newCredit: true,
    creditProgram,
    creditAmount: 1850000000,
    creditCurrency: "RUB",
    creditTermMonths: 36,
    bank: "Банк 1",
    financialGroupParticipant: "Лизинг",
    status: "В работе",
    decisionStatus: "Ожидается заключение залоговой службы",
    comment: "Провести первоначальную оценку складского комплекса для оформления нового корпоративного кредита.",
    contractId: "",
    contractIds: [],
    deals: [{
      clientName: sourceApplication.clientName,
      inn: sourceApplication.participantInn,
      contractId: "",
      contractNumber: "",
      contractDate: "",
      product: "Кредит",
      limit: 1850000000,
      currency: "RUB",
      collateralIds,
      pledgeContractLinks: []
    }],
    collateralIds,
    taskIds: [taskId],
    documents: []
  };
  const application = {
    ...applicationDefaults,
    ...existingApplication,
    id: applicationId,
    number: applicationId,
    applicationType: applicationDefaults.applicationType,
    applicationSubtype: applicationDefaults.applicationSubtype,
    applicationPurpose: applicationDefaults.applicationPurpose,
    newCredit: true,
    creditProgram,
    creditAmount: 1850000000,
    creditCurrency: "RUB",
    creditTermMonths: 36,
    bank: "Банк 1",
    financialGroupParticipant: "Лизинг",
    status: applicationDefaults.status,
    collateralIds,
    taskIds: suppressFixtureTask
      ? (Array.isArray(existingApplication.taskIds) ? existingApplication.taskIds.filter((id) => id !== taskId) : [])
      : [...new Set([...(Array.isArray(existingApplication.taskIds) ? existingApplication.taskIds : []), taskId])],
    deals: applicationDefaults.deals
  };
  const task = {
    ...JSON.parse(JSON.stringify(sourceTask)),
    ...JSON.parse(JSON.stringify(existingTask))
  };
  Object.assign(task, {
    id: taskId,
    type: sourceTask.type,
    title: "Оценить складской комплекс для нового кредита",
    applicationId,
    applicationNumber: applicationId,
    collateralId: collateralIds[0] || "",
    collateralIds,
    parentTaskId: "",
    contractId: "",
    contractNumber: "",
    status: "Назначена",
    dueDate: "2026-12-05",
    createdAt: "2026-11-27 10:15",
    source: "Заявка",
    applicationSource: "Ручное создание",
    createdFromApplicationAutomatically: true,
    author: application.initiator,
    assignee: "Павел Смирнов",
    initiatorSegment: application.initiatorSegment,
    assignmentComment: "Определить актуальную рыночную и залоговую стоимость складского комплекса для нового корпоративного кредита.",
    history: existingTask.history?.length ? existingTask.history : [{
      date: "2026-11-27 10:15",
      user: application.initiator,
      action: "Создание задачи",
      status: "Назначена",
      oldValue: "-",
      newValue: "Назначена",
      comment: `Задача оценки создана по заявке ${applicationId} для нового кредита.`
    }]
  });
  delete task.screenshotFixtureKey;

  if (existingApplicationIndex >= 0) applications[existingApplicationIndex] = application;
  else applications.push(application);
  if (suppressFixtureTask) {
    if (existingTaskIndex >= 0) tasks.splice(existingTaskIndex, 1);
  } else if (existingTaskIndex >= 0) tasks[existingTaskIndex] = task;
  else tasks.push(task);
}

function ensureValuationWorkflowDemoData(data, savedState) {
  const applicationId = "app-1226-002";
  const taskSpecs = [
    {
      id: "s-1226-0003",
      type: "Первичный осмотр",
      collateralIds: ["COL-DEMO-VALFLOW-RE-001", "COL-DEMO-VALFLOW-RE-002"],
      title: "Осмотреть складские объекты ООО СибТрансСервис",
      createdAt: "2026-12-01 10:10",
      startedAt: "2026-12-01 10:25",
      expertAt: "2026-12-02 15:10",
      completedAt: "2026-12-02 15:25",
      dueDate: "2026-12-03",
      assignee: "Павел Смирнов",
      expertOutcome: "Положительное",
      expertComment: "Оба объекта осмотрены. Кадастровые номера, площадь и адреса соответствуют документам; видимых повреждений не выявлено.",
      expertConclusion: "Складские объекты идентифицированы и пригодны для оценки. Замечаний по результатам осмотра нет.",
      attachmentName: "Акт осмотра недвижимости s-1226-0003.pdf",
      inspectionVisitMethod: "Мобильный оценщик (МО)",
      inspectionAddress: "Новосибирск, ул. Станционная, 60"
    },
    {
      id: "s-1226-0004",
      type: "Первичный осмотр",
      collateralIds: ["COL-DEMO-VALFLOW-EQ-001", "COL-DEMO-VALFLOW-EQ-002"],
      title: "Осмотреть оборудование ООО СибТрансСервис",
      createdAt: "2026-12-01 10:20",
      startedAt: "2026-12-01 10:40",
      expertAt: "2026-12-02 16:00",
      completedAt: "2026-12-02 16:15",
      dueDate: "2026-12-03",
      assignee: "Дмитрий Орлов",
      expertOutcome: "Положительное с замечаниями",
      expertComment: "Оборудование идентифицировано по инвентарным и заводским номерам. На компрессоре выявлен обычный эксплуатационный износ, работоспособность сохранена.",
      expertConclusion: "Оба объекта доступны для оценки. Эксплуатационный износ компрессора учесть при определении стоимости.",
      attachmentName: "Акт осмотра оборудования s-1226-0004.pdf",
      inspectionVisitMethod: "Выездной сотрудник",
      inspectionAddress: "Новосибирск, ул. Станционная, 60"
    },
    {
      id: "c-1226-0001",
      type: "Списочная переоценка",
      collateralIds: ["COL-DEMO-VALFLOW-RE-001", "COL-DEMO-VALFLOW-RE-002"],
      title: "Оценить складские объекты ООО СибТрансСервис",
      createdAt: "2026-12-02 16:30",
      startedAt: "2026-12-02 16:50",
      expertAt: "2026-12-02 18:15",
      completedAt: "2026-12-02 18:30",
      dueDate: "2026-12-04",
      assignee: "Елена Морозова",
      expertOutcome: "Положительное",
      expertComment: "Подобраны рыночные аналоги с учетом местоположения, площади и назначения объектов. Стоимость подтверждена.",
      expertConclusion: "Рыночная стоимость складских объектов составляет 392 000 000 руб.; залоговая стоимость — 294 000 000 руб.",
      attachmentName: "Заключение об оценке недвижимости c-1226-0001.pdf"
    },
    {
      id: "c-1226-0002",
      type: "Списочная переоценка",
      collateralIds: ["COL-DEMO-VALFLOW-EQ-001", "COL-DEMO-VALFLOW-EQ-002"],
      title: "Оценить оборудование ООО СибТрансСервис",
      createdAt: "2026-12-02 16:40",
      startedAt: "2026-12-02 17:00",
      expertAt: "2026-12-02 19:00",
      completedAt: "2026-12-02 19:15",
      dueDate: "2026-12-04",
      assignee: "Павел Смирнов",
      expertOutcome: "Положительное с замечаниями",
      expertComment: "Стоимость рассчитана с учетом состояния оборудования и зафиксированного эксплуатационного износа компрессора.",
      expertConclusion: "Рыночная стоимость оборудования составляет 47 000 000 руб.; залоговая стоимость — 35 250 000 руб.",
      attachmentName: "Заключение об оценке оборудования c-1226-0002.pdf"
    }
  ];
  const deletedIds = new Set((Array.isArray(savedState?.deletedApplicationIds) ? savedState.deletedApplicationIds : [])
    .map((value) => String(value || "").trim()));
  if (deletedIds.has(applicationId)) return;

  const applications = Array.isArray(data.applications) ? data.applications : (data.applications = []);
  const tasks = Array.isArray(data.tasks) ? data.tasks : (data.tasks = []);
  const collaterals = Array.isArray(data.collaterals) ? data.collaterals : (data.collaterals = []);
  if (applications.some((item) => item.id === applicationId || item.number === applicationId)) return;
  if (taskSpecs.some((spec) => tasks.some((task) => task.id === spec.id))) return;

  const clientName = "ООО СибТрансСервис";
  const clientInn = "540 812 3456";
  const pledgor = { name: clientName, idn: clientInn, role: "Залогодатель", share: "100%", subjectType: "ЮЛ" };
  const createdAt = "2026-12-01";
  const pledgeContracts = {
    realEstate: { number: "ZL-26/912-RE", date: "2026-11-20" },
    equipment: { number: "ZL-26/912-EQ", date: "2026-11-21" }
  };
  const collateralSpecs = [
    { id: "COL-DEMO-VALFLOW-RE-001", type: "Объекты недвижимости", name: "Складской корпус № 3", profileIdentifier: "54:35:061500:7840", subType: "Здания", area: "1 820", year: "2018", market: 218000000, pledge: 163500000, fair: 196000000, contract: pledgeContracts.realEstate },
    { id: "COL-DEMO-VALFLOW-RE-002", type: "Объекты недвижимости", name: "Административно-складской корпус", profileIdentifier: "54:35:061500:7841", subType: "Здания", area: "1 460", year: "2020", market: 174000000, pledge: 130500000, fair: 156000000, contract: pledgeContracts.realEstate },
    { id: "COL-DEMO-VALFLOW-EQ-001", type: "Оборудование", name: "Обрабатывающий центр DMG MORI CMX 600 V", profileIdentifier: "ST-NSK-2020-114", serial: "CMX600-20-18114", maker: "DMG MORI", year: "2020", market: 38200000, pledge: 28650000, fair: 34380000, contract: pledgeContracts.equipment },
    { id: "COL-DEMO-VALFLOW-EQ-002", type: "Оборудование", name: "Винтовой компрессор Atlas Copco GA75", profileIdentifier: "ST-NSK-2022-071", serial: "GA75-22-71083", maker: "Atlas Copco", year: "2022", market: 8800000, pledge: 6600000, fair: 7920000, contract: pledgeContracts.equipment }
  ];

  collateralSpecs.forEach((spec) => {
    if (collaterals.some((item) => item.id === spec.id)) return;
    const isRealEstate = spec.type === "Объекты недвижимости";
    const address = isRealEstate
      ? `Новосибирская область, г. Новосибирск, ул. Станционная, 60, ${spec.name.toLocaleLowerCase("ru-RU")}`
      : "Новосибирская область, г. Новосибирск, ул. Станционная, 60, производственный корпус";
    const suzNumber = getNextMonthlyCollateralNumber(collaterals, createdAt);
    collaterals.push({
      id: spec.id,
      suzNumber,
      createdAt,
      updatedAt: `${createdAt} 09:00`,
      type: spec.type,
      name: spec.name,
      description: isRealEstate ? `${spec.name}, площадь ${spec.area} кв. м` : `${spec.name}, заводской № ${spec.serial}`,
      profileIdentifierType: isRealEstate ? "Кадастровый номер" : "Инвентарный номер",
      profileIdentifier: spec.profileIdentifier,
      clientName,
      clientId: clientInn,
      clientType: "ЮЛ",
      gsz: clientName,
      pledgors: [pledgor],
      region: "Новосибирская область",
      city: "Новосибирск",
      address,
      addressFields: {
        "Субъект РФ": "Новосибирская область",
        "Город": "Новосибирск",
        "Улица": "ул. Станционная",
        "Дом": "60",
        "Адрес в неструктурированном виде": address
      },
      fields: isRealEstate ? {
        "Подвид залога": spec.subType,
        "Кадастровый номер": spec.profileIdentifier,
        "Площадь, кв. м": spec.area,
        "Год постройки": spec.year,
        "Назначение": "Производственно-складское"
      } : {
        "Подвид залога": "Машины и оборудование",
        "Инвентарный номер": spec.profileIdentifier,
        "Заводской номер": spec.serial,
        "Серийный номер": spec.serial,
        "Производитель": spec.maker,
        "Год выпуска": spec.year,
        "Техническое состояние": "Исправен"
      },
      marketValue: spec.market,
      pledgeValue: spec.pledge,
      allocatedValue: spec.pledge,
      fairValue: spec.fair,
      status: "В залоге",
      appraisalStatus: "Действует",
      appraisalDue: "2027-12-02",
      evaluations: [{ date: "2026-12-02", appraiser: "ООО Сибирская оценочная компания", market: spec.market, pledge: spec.pledge, fair: spec.fair, method: "Сравнительный и затратный подходы", status: "Действует" }],
      pledgeContracts: [{ ...spec.contract }],
      encumbrances: [{ ...spec.contract, type: isRealEstate ? "Ипотека" : "Залог движимого имущества", amount: spec.pledge, status: "Зарегистрировано" }],
      documents: [{ name: isRealEstate ? `Выписка ЕГРН ${spec.profileIdentifier}.pdf` : `Паспорт оборудования ${spec.profileIdentifier}.pdf`, type: "Правоустанавливающий документ", required: true, status: "Получен", date: "2026-11-28" }]
    });
  });

  const collateralIds = collateralSpecs.map((item) => item.id);
  const collateralById = new Map(collaterals.map((item) => [item.id, item]));
  const inspectionTemplate = tasks.find((task) => task.type === "Первичный осмотр");
  const valuationTemplate = tasks.find((task) => task.type === "Списочная переоценка");
  if (!inspectionTemplate || !valuationTemplate || collateralIds.some((id) => !collateralById.has(id))) return;

  const taskGroups = taskSpecs.map((spec) => {
    const template = spec.type === "Первичный осмотр" ? inspectionTemplate : valuationTemplate;
    const task = JSON.parse(JSON.stringify(template));
    const isInspection = spec.type === "Первичный осмотр";
    const groupCollateralIds = [...spec.collateralIds];
    const taskDocument = {
      title: "Экспертное заключение по задаче",
      name: spec.attachmentName,
      category: "expertConclusion",
      target: "task",
      status: "Сформирован",
      documentDate: spec.expertAt.slice(0, 10),
      date: spec.expertAt.slice(0, 10),
      author: spec.assignee,
      content: [spec.expertComment, spec.expertConclusion]
    };
    Object.assign(task, {
      id: spec.id,
      type: spec.type,
      title: spec.title,
      collateralId: groupCollateralIds[0],
      collateralIds: groupCollateralIds,
      applicationId,
      applicationNumber: applicationId,
      parentTaskId: "",
      contractId: "",
      contractNumber: "",
      client: clientName,
      clientInn,
      initiatorSegment: "Корпоративный бизнес",
      bank: "Банк 1",
      author: "Мария Петрова",
      assignee: spec.assignee,
      status: "Завершена",
      createdAt: spec.createdAt,
      dueDate: spec.dueDate,
      completedAt: spec.completedAt,
      sla: "В срок",
      priority: "Средний",
      source: "Заявка",
      applicationSource: "Ручное создание",
      createdFromApplicationAutomatically: true,
      assignmentComment: isInspection
        ? `Осмотреть объекты группы и зафиксировать состояние: ${spec.title}.`
        : `Определить рыночную и залоговую стоимость объектов группы после завершения осмотров: ${spec.title}.`,
      result: spec.expertComment,
      expertDocumentDate: spec.expertAt.slice(0, 10),
      expertOutcome: spec.expertOutcome,
      expertComment: spec.expertComment,
      expertConclusion: spec.expertConclusion,
      documents: [taskDocument],
      history: [
        { date: spec.completedAt, user: spec.assignee, action: "Завершение задачи", status: "Завершена", oldValue: "В работе", newValue: "Завершена", comment: spec.expertConclusion },
        { date: spec.expertAt, user: spec.assignee, action: "Формирование экспертного заключения", status: "В работе", oldValue: "-", newValue: spec.attachmentName, comment: "Заключение сформировано и приложено к задаче." },
        { date: spec.startedAt, user: spec.assignee, action: "Взятие задачи в работу", status: "В работе", oldValue: "Назначена", newValue: "В работе", comment: "Исполнитель приступил к выполнению задачи." },
        { date: spec.createdAt, user: "Мария Петрова", action: "Создание задачи", status: "Назначена", oldValue: "-", newValue: "Назначена", comment: `Задача создана верификатором из заявки ${applicationId}.` }
      ]
    });
    if (isInspection) {
      const visitDate = spec.completedAt.slice(0, 10);
      Object.assign(task, {
        inspectionFormat: "Физический осмотр",
        inspectionVisitMethod: spec.inspectionVisitMethod,
        inspectionVisitDate: visitDate,
        inspectionVisitTime: "11:00",
        inspectionVisitAddress: spec.inspectionAddress,
        inspectionGeneralResult: { result: "Положительный", comment: spec.expertComment },
        inspectionResolutions: {},
        inspectionActual: { dateTime: `${visitDate}T11:00`, address: spec.inspectionAddress, executor: spec.assignee },
        inspectionActualSource: "manual",
        inspectionAnswers: {},
        inspectionChecklistComments: {},
        inspectionChecklistDefaultsSuppressed: true,
        inspectionExceptions: [],
        fieldInspectionResults: {},
        photoShots: {}
      });
    } else {
      task.marketAnalogManualValues = {};
      task.appraisalResults = Object.fromEntries(groupCollateralIds.map((id) => {
        const collateral = collateralById.get(id);
        return [id, {
          marketValue: collateral.marketValue,
          pledgeValue: collateral.pledgeValue,
          fairValue: collateral.fairValue,
          appraisalDate: spec.expertAt.slice(0, 10),
          appraiser: "ООО Сибирская оценочная компания"
        }];
      }));
    }
    delete task.screenshotFixtureKey;
    return task;
  });

  const applicationHistory = [
    { date: "2026-12-01 09:00", user: "Анна Кузнецова", action: "Создание заявки", status: "Черновик", oldValue: "-", newValue: "Черновик", comment: "Инициатор создал заявку на первоначальную оценку залоговых объектов для нового кредита." },
    { date: "2026-12-01 09:15", user: "Анна Кузнецова", action: "Отправка заявки", status: "Новая", oldValue: "Черновик", newValue: "Новая", comment: "Заявка направлена на проверку верификатору управления оценки." },
    { date: "2026-12-01 09:35", user: "Мария Петрова", action: "Принятие заявки в работу", status: "В работе", oldValue: "Новая", newValue: "В работе", comment: "Верификатор проверил заявку и принял ее в работу." },
    { date: "2026-12-01 10:10", user: "Мария Петрова", action: "Создание задачи на осмотр", status: "В работе", oldValue: "-", newValue: "s-1226-0003", comment: "Создана задача на осмотр двух объектов недвижимости." },
    { date: "2026-12-01 10:20", user: "Мария Петрова", action: "Создание задачи на осмотр", status: "В работе", oldValue: "-", newValue: "s-1226-0004", comment: "Создана задача на осмотр двух объектов оборудования." },
    { date: "2026-12-02 15:25", user: "Павел Смирнов", action: "Завершение задачи осмотра", status: "В работе", oldValue: "s-1226-0003 · В работе", newValue: "s-1226-0003 · Завершена", comment: "Заключение по объектам недвижимости сформировано." },
    { date: "2026-12-02 16:15", user: "Дмитрий Орлов", action: "Завершение задачи осмотра", status: "В работе", oldValue: "s-1226-0004 · В работе", newValue: "s-1226-0004 · Завершена", comment: "Заключение по оборудованию сформировано; замечание об износе учтено." },
    { date: "2026-12-02 16:30", user: "Мария Петрова", action: "Создание задачи на оценку", status: "В работе", oldValue: "-", newValue: "c-1226-0001", comment: "После завершения осмотров создана задача на оценку недвижимости." },
    { date: "2026-12-02 16:40", user: "Мария Петрова", action: "Создание задачи на оценку", status: "В работе", oldValue: "-", newValue: "c-1226-0002", comment: "После завершения осмотров создана задача на оценку оборудования." },
    { date: "2026-12-02 18:30", user: "Елена Морозова", action: "Завершение задачи оценки", status: "В работе", oldValue: "c-1226-0001 · В работе", newValue: "c-1226-0001 · Завершена", comment: "Заключение по стоимости недвижимости сформировано." },
    { date: "2026-12-02 19:15", user: "Павел Смирнов", action: "Завершение задачи оценки", status: "В работе", oldValue: "c-1226-0002 · В работе", newValue: "c-1226-0002 · Завершена", comment: "Заключение по стоимости оборудования сформировано." },
    { date: "2026-12-02 19:20", user: "Система", action: "Задачи завершены", status: "Задачи завершены", oldValue: "В работе", newValue: "Задачи завершены", comment: "Все связанные задачи осмотра и оценки завершены; заявка передана верификатору для итоговой проверки." },
    { date: "2026-12-02 19:35", user: "Мария Петрова", action: "Повторное принятие заявки в работу", status: "В работе", oldValue: "Задачи завершены", newValue: "В работе", comment: "Верификатор повторно принял заявку для формирования итогового заключения." }
  ];

  const application = {
    id: applicationId,
    number: applicationId,
    createdAt: "2026-12-01 09:00",
    source: "Ручное создание",
    applicationType: "Оценка залога",
    applicationSubtype: "Первоначальная оценка",
    applicationPurpose: "Новый кредит / новая сделка",
    initiator: "Анна Кузнецова",
    verifier: "Мария Петрова",
    initiatorSegment: "Корпоративный бизнес",
    bank: "Банк 1",
    financialGroupParticipant: "Лизинг",
    clientName,
    participantName: clientName,
    participantInn: clientInn,
    newCredit: true,
    creditProgram: "Корпоративный оборотный кредит",
    creditAmount: 450000000,
    creditCurrency: "RUB",
    creditTermMonths: 36,
    status: "В работе",
    decisionStatus: "Верификатор готовит итоговое заключение",
    comment: "Провести осмотр и первоначальную оценку складских объектов и оборудования для нового корпоративного кредита.",
    contractId: "",
    contractIds: [],
    dealScopeExplicit: true,
    deals: [{
      clientName,
      inn: clientInn,
      contractId: "",
      contractNumber: "",
      contractDate: "",
      product: "Кредит",
      limit: 450000000,
      currency: "RUB",
      includedInApplication: true,
      collateralIds,
      pledgeContractLinks: [
        { ...pledgeContracts.realEstate, collateralIds: collateralIds.slice(0, 2) },
        { ...pledgeContracts.equipment, collateralIds: collateralIds.slice(2) }
      ]
    }],
    collateralIds,
    taskIds: taskGroups.map((task) => task.id),
    history: applicationHistory.reverse(),
    documents: []
  };

  tasks.push(...taskGroups);
  applications.push(application);
}

function shouldSuppressPersistedValuationFixtureTask(savedState) {
  const applicationId = "app-1126-016";
  const taskId = "c-1126-0007";
  const application = (Array.isArray(savedState?.applications) ? savedState.applications : [])
    .find((item) => item?.id === applicationId || item?.number === applicationId);
  if (!application) return false;
  const savedTasks = Array.isArray(savedState?.tasks) ? savedState.tasks : [];
  const taskIsSaved = savedTasks.some((task) => task?.id === taskId);
  const taskIsLinked = Array.isArray(application.taskIds) && application.taskIds.includes(taskId);
  return !taskIsSaved && !taskIsLinked;
}

function getPledgeContractRecords(collateral = {}) {
  const records = Array.isArray(collateral.pledgeContracts)
    ? collateral.pledgeContracts
    : Array.isArray(collateral.encumbrances) ? collateral.encumbrances : [];
  return records.map((record) => ({
    number: String(record?.pledgeContractNumber || record?.number || "").trim(),
    date: String(record?.pledgeContractDate || record?.date || "").trim(),
    linkedContract: String(record?.linkedContract || record?.contract || record?.pledgeContractMainContractId || "").trim()
  })).filter((record) => record.number || record.date);
}

function getFallbackPledgeContract(application, dealIndex, collateralIndex) {
  const number = String(application?.number || application?.id || "").match(/^app-(\d{2})(\d{2})(\d{4})-(\d{3})$/i);
  const date = String(application?.createdAt || "").slice(0, 10);
  const dateMatch = date.match(/^\d{4}-\d{2}-\d{2}$/);
  const year = number?.[3]?.slice(-2) || (dateMatch ? date.slice(2, 4) : "26");
  const sequence = String((dealIndex * 100) + collateralIndex + 1).padStart(3, "0");
  const numberPart = number ? `${number[1]}${number[2]}` : "DEMO";
  return { number: `ZL-${year}/${numberPart}-${sequence}`, date: dateMatch ? date : "2026-11-01" };
}

function collectPledgeLinks(collateralIds, collateralById, contractNumber) {
  const entries = collateralIds.flatMap((id) => {
    const collateral = collateralById.get(id);
    return getPledgeContractRecords(collateral).map((record) => ({ ...record, collateralId: id }));
  });
  const expectedContract = String(contractNumber || "").trim().toLocaleLowerCase("ru-RU");
  const matchingEntries = expectedContract
    ? entries.filter((entry) => entry.linkedContract.toLocaleLowerCase("ru-RU") === expectedContract)
    : [];
  const selectedEntries = matchingEntries.length ? matchingEntries : entries;
  const grouped = new Map();
  selectedEntries.forEach((entry) => {
    if (!entry.number || !entry.date) return;
    const key = JSON.stringify([entry.number, entry.date]);
    const link = grouped.get(key) || { number: entry.number, date: entry.date, collateralIds: [] };
    if (!link.collateralIds.includes(entry.collateralId)) link.collateralIds.push(entry.collateralId);
    grouped.set(key, link);
  });
  return [...grouped.values()];
}

function normalizeExistingPledgeLinks(value, collateralIds, collateralById) {
  const allowedIds = new Set(collateralIds);
  const grouped = new Map();
  (Array.isArray(value) ? value : []).forEach((item) => {
    const number = String(item?.number || item?.pledgeContractNumber || "").trim();
    const date = String(item?.date || item?.pledgeContractDate || "").trim();
    if (!number || !date) return;
    const referencedIds = [...new Set([
      ...(Array.isArray(item?.collateralIds) ? item.collateralIds : []),
      item?.collateralId
    ].filter(Boolean))];
    const hasMatchingAgreement = (id) => getPledgeContractRecords(collateralById.get(id))
      .some((record) => record.number === number && record.date === date);
    const relatedIds = referencedIds.filter((id) => allowedIds.has(id) && hasMatchingAgreement(id));
    const inferredIds = relatedIds.length ? relatedIds : collateralIds.filter(hasMatchingAgreement);
    if (!inferredIds.length) return;
    const key = JSON.stringify([number, date]);
    const link = grouped.get(key) || { number, date, collateralIds: [] };
    inferredIds.forEach((id) => {
      if (!link.collateralIds.includes(id)) link.collateralIds.push(id);
    });
    grouped.set(key, link);
  });
  return [...grouped.values()];
}

export function hydrateApplicationDemoData(data, { savedState } = {}) {
  ensureCompletedApplicationDemoData(data);
  ensureInspectionFromValuationDemoData(data);
  ensureInspectionShowcaseExamples(data, savedState);
  ensureNoCityCollateralApplicationDemoData(data, savedState);
  ensureNewCreditValuationDemoData(data, {
    suppressFixtureTask: shouldSuppressPersistedValuationFixtureTask(savedState)
  });
  ensureValuationWorkflowDemoData(data, savedState);
  const collaterals = Array.isArray(data?.collaterals) ? data.collaterals : [];
  const applications = Array.isArray(data?.applications) ? data.applications : [];
  const largeInspection = (Array.isArray(data?.tasks) ? data.tasks : []).find((task) => task.id === "s-1126-0007");
  if (largeInspection) largeInspection.inspectionVisitMethod = "Сюрвейер (СК)";
  const creditShowcase = applications.find((application) => application.id === "app-1126-013" || application.number === "app-1126-013");
  if (creditShowcase) {
    Object.assign(creditShowcase, {
      newCredit: true,
      creditProgram: "Корпоративный оборотный кредит",
      creditAmount: 1850000000,
      creditCurrency: "RUB",
      creditTermMonths: 36
    });
  }
  const collateralById = new Map(collaterals.map((collateral) => [collateral.id, collateral]));

  applications.forEach((application, applicationIndex) => {
    if (!String(application.bank || "").trim()) application.bank = DEMO_BANKS[applicationIndex % DEMO_BANKS.length];
    if (!String(application.financialGroupParticipant || "").trim()) {
      application.financialGroupParticipant = DEMO_FINANCIAL_GROUP_PARTICIPANTS[applicationIndex % DEMO_FINANCIAL_GROUP_PARTICIPANTS.length];
    }

    const deals = Array.isArray(application.deals) ? application.deals : [];
    deals.forEach((deal, dealIndex) => {
      const dealCollateralIds = Array.isArray(deal.collateralIds) && deal.collateralIds.length
        ? deal.collateralIds
        : application.collateralIds;
      const collateralIds = [...new Set(Array.isArray(dealCollateralIds) ? dealCollateralIds : [])]
        .filter((id) => collateralById.has(id));
      let links = normalizeExistingPledgeLinks(deal.pledgeContractLinks, collateralIds, collateralById);
      if (links.length) {
        deal.pledgeContractLinks = links;
        return;
      }

      links = collectPledgeLinks(collateralIds, collateralById, deal.contractNumber);

      if (!links.length && collateralIds.length) {
        links = collateralIds.map((id, collateralIndex) => {
          const fallback = getFallbackPledgeContract(application, dealIndex, collateralIndex);
          const collateral = collateralById.get(id);
          if (!Array.isArray(collateral.pledgeContracts)) collateral.pledgeContracts = [];
          const hasContract = collateral.pledgeContracts.some((record) =>
            String(record?.pledgeContractNumber || record?.number || "").trim() === fallback.number
            && String(record?.pledgeContractDate || record?.date || "").trim() === fallback.date
          );
          if (!hasContract) collateral.pledgeContracts.push({ number: fallback.number, date: fallback.date });
          return { ...fallback, collateralIds: [id] };
        });
      }

      deal.pledgeContractLinks = links;
    });
  });

  return data;
}
