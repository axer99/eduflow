/**
 * Comprehensive Deterministic Demo Seeder for EduFlow (Tunisian University LMD Platform)
 * Populates realistic academic data:
 * - Academic Years, Semesters, Tracks
 * - 10 Teachers, 30 Students across 3 Groups
 * - 5 Courses with LMD evaluation rules & timetables
 * - Attendance history with Present, Absent, and Justified records
 * - TP assignments, Binôme submissions, SHA-256 receipts
 * - Plagiarism test cases, Rubric grades, Appeals, and Q&A forums
 */

const GATEWAY = process.env.GATEWAY_URL || 'http://localhost:8080';

async function api(path, options = {}) {
  const url = `${GATEWAY}${path}`;
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (!res.ok) {
    throw new Error(`API ${options.method || 'GET'} ${path} failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log('==> Starting EduFlow University LMD Comprehensive Seeder...');

  // 1. Authenticate Admin
  console.log('--> Logging in as Administrator...');
  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@eduflow.local', password: 'ChangeMe123!' }),
  });
  const adminToken = adminLogin.token;
  const adminHeaders = { Authorization: `Bearer ${adminToken}` };

  // 2. Academic Hierarchy
  console.log('--> Creating Academic Year, Semesters & Tracks...');
  let academicYears = await api('/api/academic-years', { headers: adminHeaders });
  let currentYear = academicYears.find((y) => y.code === '2026-2027');
  if (!currentYear) {
    currentYear = await api('/api/academic-years', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: '2026-2027',
        name: 'Année Universitaire 2026-2027',
        startDate: '2026-09-15',
        endDate: '2027-06-30',
        isCurrent: true,
      }),
    });
  }

  let semesters = await api('/api/semesters', { headers: adminHeaders });
  let s1 = semesters.find((s) => s.code === 'S1');
  if (!s1) {
    s1 = await api('/api/semesters', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        academicYearId: currentYear.id,
        code: 'S1',
        name: 'Semestre 1 (Automne)',
        startDate: '2026-09-15',
        endDate: '2027-01-31',
        isCurrent: true,
      }),
    });
  }

  let tracks = await api('/api/tracks', { headers: adminHeaders });
  let trackL3 = tracks.find((t) => t.code === 'L3-DSI');
  if (!trackL3) {
    trackL3 = await api('/api/tracks', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'L3-DSI',
        name: "Licence 3 Développement des Systèmes d'Information",
        department: 'Informatique',
      }),
    });
  }

  // 3. Groups
  console.log('--> Creating Student Groups...');
  let groups = await api('/api/groups', { headers: adminHeaders });
  const groupNames = ['L3-DSI-G1', 'L3-DSI-G2', 'M1-SRI-G1'];
  const groupMap = {};
  for (const gName of groupNames) {
    let grp = groups.find((g) => g.name === gName);
    if (!grp) {
      grp = await api('/api/groups', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ name: gName }),
      });
    }
    groupMap[gName] = grp;
  }

  // 4. Provision Teachers
  console.log('--> Provisioning 10 Teachers...');
  const teachersData = [
    { email: 'prof.benali@eduflow.local', fullName: 'Dr. Sami Ben Ali' },
    { email: 'prof.trabelsi@eduflow.local', fullName: 'Dr. Nadia Trabelsi' },
    { email: 'prof.gharbi@eduflow.local', fullName: 'M. Karim Gharbi' },
    { email: 'prof.mansouri@eduflow.local', fullName: 'Dr. Leïla Mansouri' },
    { email: 'prof.hammami@eduflow.local', fullName: 'Dr. Mohamed Hammami' },
    { email: 'prof.karray@eduflow.local', fullName: 'M. Youssef Karray' },
    { email: 'prof.ayadi@eduflow.local', fullName: 'Dr. Inès Ayadi' },
    { email: 'prof.bouazizi@eduflow.local', fullName: 'Mme. Rim Bouazizi' },
    { email: 'prof.chebbi@eduflow.local', fullName: 'M. Tarak Chebbi' },
    { email: 'prof.driss@eduflow.local', fullName: 'Dr. Salma Driss' },
  ];

  const page1 = await api('/api/auth/users?limit=100&page=1', { headers: adminHeaders });
  const page2 = await api('/api/auth/users?limit=100&page=2', { headers: adminHeaders });
  const userByEmail = new Map([...page1, ...page2].map((u) => [u.email.toLowerCase(), u]));

  async function getOrCreateUser(item, role) {
    let u = userByEmail.get(item.email.toLowerCase());
    if (u) return u;
    try {
      u = await api('/api/auth/users', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          email: item.email,
          fullName: item.fullName,
          role,
          password: 'EduFlow123!',
        }),
      });
      userByEmail.set(item.email.toLowerCase(), u);
      return u;
    } catch {
      const p1 = await api('/api/auth/users?limit=100&page=1', { headers: adminHeaders });
      const p2 = await api('/api/auth/users?limit=100&page=2', { headers: adminHeaders });
      for (const x of [...p1, ...p2]) userByEmail.set(x.email.toLowerCase(), x);
      return userByEmail.get(item.email.toLowerCase());
    }
  }

  const teacherMap = {};
  for (const t of teachersData) {
    teacherMap[t.email] = await getOrCreateUser(t, 'teacher');
  }

  // 5. Provision Students
  console.log('--> Provisioning 30 Students...');
  const studentsData = [
    { email: 'etudiant.amiri@eduflow.local', fullName: 'Yassine Amiri', group: 'L3-DSI-G1' },
    { email: 'etudiant.bouslama@eduflow.local', fullName: 'Mariem Bouslama', group: 'L3-DSI-G1' },
    { email: 'etudiant.chalbi@eduflow.local', fullName: 'Ahmed Chalbi', group: 'L3-DSI-G1' },
    { email: 'etudiant.dridi@eduflow.local', fullName: 'Fatma Dridi', group: 'L3-DSI-G1' },
    { email: 'etudiant.ellouze@eduflow.local', fullName: 'Mehdi Ellouze', group: 'L3-DSI-G1' },
    { email: 'etudiant.fehri@eduflow.local', fullName: 'Nour Fehri', group: 'L3-DSI-G1' },
    { email: 'etudiant.gasmi@eduflow.local', fullName: 'Bilel Gasmi', group: 'L3-DSI-G1' },
    { email: 'etudiant.haddad@eduflow.local', fullName: 'Sarra Haddad', group: 'L3-DSI-G1' },
    { email: 'etudiant.jabri@eduflow.local', fullName: 'Omar Jabri', group: 'L3-DSI-G1' },
    { email: 'etudiant.khaled@eduflow.local', fullName: 'Aya Khaled', group: 'L3-DSI-G1' },

    { email: 'etudiant.laabidi@eduflow.local', fullName: 'Hamza Laabidi', group: 'L3-DSI-G2' },
    { email: 'etudiant.majoul@eduflow.local', fullName: 'Cyrine Majoul', group: 'L3-DSI-G2' },
    { email: 'etudiant.naceur@eduflow.local', fullName: 'Skander Naceur', group: 'L3-DSI-G2' },
    { email: 'etudiant.ouertani@eduflow.local', fullName: 'Eya Ouertani', group: 'L3-DSI-G2' },
    { email: 'etudiant.rahal@eduflow.local', fullName: 'Anis Rahal', group: 'L3-DSI-G2' },
    { email: 'etudiant.saidi@eduflow.local', fullName: 'Rania Saidi', group: 'L3-DSI-G2' },
    { email: 'etudiant.tlili@eduflow.local', fullName: 'Walid Tlili', group: 'L3-DSI-G2' },
    { email: 'etudiant.yahyaoui@eduflow.local', fullName: 'Chaima Yahyaoui', group: 'L3-DSI-G2' },
    { email: 'etudiant.zitouni@eduflow.local', fullName: 'Fares Zitouni', group: 'L3-DSI-G2' },
    { email: 'etudiant.bahri@eduflow.local', fullName: 'Hiba Bahri', group: 'L3-DSI-G2' },

    { email: 'etudiant.chouchane@eduflow.local', fullName: 'Taha Chouchane', group: 'M1-SRI-G1' },
    { email: 'etudiant.debbi@eduflow.local', fullName: 'Salima Debbi', group: 'M1-SRI-G1' },
    { email: 'etudiant.ferchichi@eduflow.local', fullName: 'Ghassen Ferchichi', group: 'M1-SRI-G1' },
    { email: 'etudiant.guirat@eduflow.local', fullName: 'Wiem Guirat', group: 'M1-SRI-G1' },
    { email: 'etudiant.hedi@eduflow.local', fullName: 'Moncef Hedi', group: 'M1-SRI-G1' },
    { email: 'etudiant.jaziri@eduflow.local', fullName: 'Khadija Jaziri', group: 'M1-SRI-G1' },
    { email: 'etudiant.khemir@eduflow.local', fullName: 'Rayen Khemir', group: 'M1-SRI-G1' },
    { email: 'etudiant.louati@eduflow.local', fullName: 'Sirine Louati', group: 'M1-SRI-G1' },
    { email: 'etudiant.mhadhbi@eduflow.local', fullName: 'Ziad Mhadhbi', group: 'M1-SRI-G1' },
    { email: 'etudiant.nefzi@eduflow.local', fullName: 'Manel Nefzi', group: 'M1-SRI-G1' },
  ];

  const studentMap = {};
  const groupStudents = { 'L3-DSI-G1': [], 'L3-DSI-G2': [], 'M1-SRI-G1': [] };

  for (const s of studentsData) {
    const user = await getOrCreateUser(s, 'student');
    studentMap[s.email] = user;
    if (user?.id) {
      groupStudents[s.group].push(user.id);
    }
  }

  // Add members to groups
  for (const [gName, studentIds] of Object.entries(groupStudents)) {
    const grp = groupMap[gName];
    await api(`/api/groups/${grp.id}/members`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ studentIds }),
    });
  }

  // 6. Create Subjects and link to groups
  console.log('--> Creating Subjects, LMD Rules & Timetables...');
  const subjectsData = [
    {
      name: 'Systèmes Répartis & Microservices',
      teacherEmail: 'prof.benali@eduflow.local',
      groups: ['L3-DSI-G1', 'L3-DSI-G2'],
      room: 'Labo Réseaux 1',
      dayOfWeek: 1, // Lundi
      startTime: '08:30',
      endTime: '11:45',
      rules: { tpWeight: 0.30, dsWeight: 0.20, examWeight: 0.50, coefficient: 4.0, credits: 6 },
    },
    {
      name: 'Bases de Données Avancées & NoSQL',
      teacherEmail: 'prof.trabelsi@eduflow.local',
      groups: ['L3-DSI-G1'],
      room: 'Salle C12',
      dayOfWeek: 2, // Mardi
      startTime: '10:15',
      endTime: '11:45',
      rules: { tpWeight: 0.20, dsWeight: 0.20, examWeight: 0.60, coefficient: 3.0, credits: 5 },
    },
    {
      name: 'Architecture Cloud & DevOps',
      teacherEmail: 'prof.gharbi@eduflow.local',
      groups: ['L3-DSI-G1'],
      room: 'Labo Cloud 2',
      dayOfWeek: 3, // Mercredi
      startTime: '14:00',
      endTime: '17:15',
      rules: { tpWeight: 0.40, dsWeight: 0.10, examWeight: 0.50, coefficient: 3.0, credits: 5 },
    },
    {
      name: 'Sécurité Réseaux & Cryptographie',
      teacherEmail: 'prof.mansouri@eduflow.local',
      groups: ['M1-SRI-G1'],
      room: 'Labo Cyber',
      dayOfWeek: 4, // Jeudi
      startTime: '08:30',
      endTime: '11:45',
      rules: { tpWeight: 0.30, dsWeight: 0.20, examWeight: 0.50, coefficient: 4.0, credits: 6 },
    },
    {
      name: 'Développement Web Moderne (Node & React)',
      teacherEmail: 'prof.hammami@eduflow.local',
      groups: ['L3-DSI-G1', 'L3-DSI-G2'],
      room: 'Amphi B',
      dayOfWeek: 5, // Vendredi
      startTime: '10:15',
      endTime: '11:45',
      rules: { tpWeight: 0.25, dsWeight: 0.25, examWeight: 0.50, coefficient: 3.5, credits: 5 },
    },
  ];

  const subjectMap = {};
  for (const s of subjectsData) {
    const teacher = teacherMap[s.teacherEmail];
    let subj = (await api('/api/subjects', { headers: adminHeaders })).find((x) => x.name === s.name);
    if (!subj) {
      subj = await api('/api/subjects', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ name: s.name, teacherId: teacher.id }),
      });
    }
    subjectMap[s.name] = subj;

    // Link groups
    for (const gName of s.groups) {
      const grp = groupMap[gName];
      await api(`/api/subjects/${subj.id}/groups`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ groupId: grp.id }),
      });
    }

    // Configure LMD Evaluation Rules (Admin authority)
    await api(`/api/grades/rules/${subj.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify(s.rules),
    });

    // Configure Timetable
    await api('/api/courses/timetable', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        subjectId: subj.id,
        groupId: groupMap[s.groups[0]].id,
        room: s.room,
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        sessionType: 'TP',
      }),
    });
  }

  console.log('--> Waiting for rosters to propagate across event consumers...');
  await sleep(2500);

  // 7. Publish Course Resources & TP Assignments
  console.log('--> Publishing TPs and Resources...');
  const profBenAli = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'prof.benali@eduflow.local', password: 'EduFlow123!' }),
  });
  const benAliHeaders = { Authorization: `Bearer ${profBenAli.token}` };
  const distSys = subjectMap['Systèmes Répartis & Microservices'];

  async function uploadTeacherResource(token, fileName, content) {
    const up = await api('/api/resources/upload-url', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ fileName, size: Buffer.byteLength(content) }),
    });
    // In Docker internal networking or local host:
    // MinIO public endpoint or localhost:9000
    const uploadUrl = up.uploadUrl.replace('http://minio:9000', 'http://localhost:9000');
    await fetch(uploadUrl, { method: 'PUT', body: content });
    return up.fileKey;
  }

  async function uploadStudentSubmission(token, resourceId, fileName, content) {
    const up = await api('/api/submissions/upload-url', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ resourceId, fileName, size: Buffer.byteLength(content) }),
    });
    const uploadUrl = up.uploadUrl.replace('http://minio:9000', 'http://localhost:9000');
    await fetch(uploadUrl, { method: 'PUT', body: content });
    return up.fileKey;
  }

  // Upload PDF files to MinIO
  const key1 = await uploadTeacherResource(profBenAli.token, 'tp1_sujet_rabbitmq.pdf', '%PDF-1.4 Sujet TP1 RabbitMQ');
  const key2 = await uploadTeacherResource(profBenAli.token, 'tp2_outbox_pattern.pdf', '%PDF-1.4 Sujet TP2 Outbox Pattern');
  const key3 = await uploadTeacherResource(profBenAli.token, 'tp3_fault_injection.pdf', '%PDF-1.4 Sujet TP3 Fault Injection');

  // TP 1
  const tp1 = await api('/api/resources', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      subjectId: distSys.id,
      kind: 'tp',
      title: 'TP 1 : Communication Asynchrone RabbitMQ & Topologies',
      fileKey: key1,
      fileName: 'tp1_sujet_rabbitmq.pdf',
      deadline: '2026-10-15T23:59:59Z', // past deadline
    }),
  });

  // TP 2
  const tp2 = await api('/api/resources', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      subjectId: distSys.id,
      kind: 'tp',
      title: 'TP 2 : Transactional Outbox Pattern & Idempotence',
      fileKey: key2,
      fileName: 'tp2_outbox_pattern.pdf',
      deadline: '2026-10-28T23:59:59Z', // past deadline
    }),
  });

  // TP 3
  const tp3 = await api('/api/resources', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      subjectId: distSys.id,
      kind: 'tp',
      title: 'TP 3 : Résilience Réseau, DLQ et Tests de Fautes',
      fileKey: key3,
      fileName: 'tp3_fault_injection.pdf',
      deadline: '2026-11-20T23:59:59Z', // upcoming
    }),
  });

  await sleep(2000);

  // 8. Seed Submissions (including Binôme)
  console.log('--> Creating Student Submissions & Binômes...');
  const yassineLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'etudiant.amiri@eduflow.local', password: 'EduFlow123!' }),
  });
  const yassineHeaders = { Authorization: `Bearer ${yassineLogin.token}` };
  const fatma = studentMap['etudiant.dridi@eduflow.local'];

  const yassineKey1 = await uploadStudentSubmission(yassineLogin.token, tp1.id, 'amiri_tp1.zip', 'PK zip content amiri tp1');
  const yassineKey2 = await uploadStudentSubmission(yassineLogin.token, tp2.id, 'binome_amiri_dridi_tp2.zip', 'PK zip content binome tp2');

  // Submissions for TP 1
  const sub1 = await api('/api/submissions', {
    method: 'POST',
    headers: yassineHeaders,
    body: JSON.stringify({
      resourceId: tp1.id,
      fileKey: yassineKey1,
      fileName: 'amiri_tp1.zip',
    }),
  });

  // Binôme submission for TP 2 (Yassine + Fatma Dridi)
  const sub2 = await api('/api/submissions', {
    method: 'POST',
    headers: yassineHeaders,
    body: JSON.stringify({
      resourceId: tp2.id,
      fileKey: yassineKey2,
      fileName: 'binome_amiri_dridi_tp2.zip',
      coStudentIds: [fatma.id],
    }),
  });

  // Mehdi Ellouze submission (late)
  const mehdiLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'etudiant.ellouze@eduflow.local', password: 'EduFlow123!' }),
  });
  const mehdiHeaders = { Authorization: `Bearer ${mehdiLogin.token}` };
  const mehdiKey = await uploadStudentSubmission(mehdiLogin.token, tp1.id, 'ellouze_tp1_rendu.zip', 'PK zip content mehdi tp1');
  const subMehdi = await api('/api/submissions', {
    method: 'POST',
    headers: mehdiHeaders,
    body: JSON.stringify({
      resourceId: tp1.id,
      fileKey: mehdiKey,
      fileName: 'ellouze_tp1_rendu.zip',
    }),
  });

  // Nour Fehri submission
  const nourLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'etudiant.fehri@eduflow.local', password: 'EduFlow123!' }),
  });
  const nourHeaders = { Authorization: `Bearer ${nourLogin.token}` };
  const nourKey = await uploadStudentSubmission(nourLogin.token, tp1.id, 'fehri_tp1.zip', 'PK zip content nour tp1');
  const subNour = await api('/api/submissions', {
    method: 'POST',
    headers: nourHeaders,
    body: JSON.stringify({
      resourceId: tp1.id,
      fileKey: nourKey,
      fileName: 'fehri_tp1.zip',
    }),
  });

  await sleep(2000);

  // 9. Grade Submissions with Rubrics
  console.log('--> Grading TP Submissions with Detailed Rubrics...');
  // Grade Yassine TP 1 (18/20)
  await api(`/api/grades/${sub1.submissionId}`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({
      value: 18.0,
      comment: 'Excellent travail sur les échanges RabbitMQ topic et la gestion des acquittements.',
      rubric: {
        architecture: 6,
        qualiteCode: 5.5,
        testsUnitaires: 6.5,
      },
      sessionType: 'PRINCIPALE',
    }),
  });

  // Grade Binôme TP 2 (17.5/20) -> propagates to Fatma Dridi automatically
  await api(`/api/grades/${sub2.submissionId}`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({
      value: 17.5,
      comment: 'Excellente implémentation du pattern outbox transactionnel en binôme.',
      rubric: {
        architecture: 6,
        idempotence: 5.5,
        robustesse: 6,
      },
      sessionType: 'PRINCIPALE',
    }),
  });

  // Grade Mehdi Ellouze (07.5/20)
  await api(`/api/grades/${subMehdi.submissionId}`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({
      value: 7.5,
      comment: 'Rendu incomplet : absence du broker et erreurs de concurrence non gérées.',
      rubric: {
        architecture: 2.5,
        qualiteCode: 2.5,
        testsUnitaires: 2.5,
      },
      sessionType: 'PRINCIPALE',
    }),
  });

  // Grade Nour Fehri (11.0/20)
  await api(`/api/grades/${subNour.submissionId}`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({
      value: 11.0,
      comment: 'Correct dans l ensemble mais manque de tests sur les Dead-Letter Queues.',
      rubric: {
        architecture: 4,
        qualiteCode: 3.5,
        testsUnitaires: 3.5,
      },
      sessionType: 'PRINCIPALE',
    }),
  });

  // Seed DS & Exam evaluations for Deliberation PV
  console.log('--> Seeding DS & Exam Evaluations for PV...');
  await api('/api/grades/evaluations', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      subjectId: distSys.id,
      evalType: 'DS',
      grades: [
        { studentId: yassineLogin.user.id, value: 16.5 },
        { studentId: fatma.id, value: 15.0 },
        { studentId: mehdiLogin.user.id, value: 8.0 },
        { studentId: nourLogin.user.id, value: 12.0 },
      ],
    }),
  });

  await api('/api/grades/evaluations', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      subjectId: distSys.id,
      evalType: 'EXAM_PRINCIPALE',
      grades: [
        { studentId: yassineLogin.user.id, value: 17.0 },
        { studentId: fatma.id, value: 16.0 },
        { studentId: mehdiLogin.user.id, value: 6.5 }, // Needs rattrapage!
        { studentId: nourLogin.user.id, value: 13.5 },
      ],
    }),
  });

  // Seed Rattrapage for Mehdi Ellouze
  await api('/api/grades/evaluations', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      subjectId: distSys.id,
      evalType: 'EXAM_RATTRAPAGE',
      grades: [
        { studentId: mehdiLogin.user.id, value: 11.5 }, // Rattrapage applied MAX(6.5, 11.5) = 11.5
      ],
    }),
  });

  // 10. Grade Appeal Submission by Nour Fehri
  console.log('--> Submitting Grade Appeal for Nour Fehri...');
  await api('/api/grades/appeals', {
    method: 'POST',
    headers: nourHeaders,
    body: JSON.stringify({
      submissionId: subNour.submissionId,
      reason: "Monsieur, les tests DLQ ont été implémentés dans le fichier test-dlq.js à la racine de l'archive. Merci de bien vouloir réexaminer la note.",
    }),
  });

  // 11. Attendance Sessions & Justifications
  console.log('--> Simulating Attendance Sessions & Absences...');
  // Session 1: Completed
  const s1Session = await api('/api/attendance/sessions', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({ subjectId: distSys.id }),
  });
  // Manual attendance overrides
  await api(`/api/attendance/sessions/${s1Session.id}/override`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({ studentId: yassineLogin.user.id, status: 'present' }),
  });
  await api(`/api/attendance/sessions/${s1Session.id}/override`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({ studentId: fatma.id, status: 'present' }),
  });
  await api(`/api/attendance/sessions/${s1Session.id}/override`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({ studentId: mehdiLogin.user.id, status: 'absent' }),
  });
  // Close Session 1
  await api(`/api/attendance/sessions/${s1Session.id}/close`, {
    method: 'POST',
    headers: benAliHeaders,
  });

  // Session 2: Completed (Mehdi absent again, Ahmed Chalbi absent)
  const s2Session = await api('/api/attendance/sessions', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({ subjectId: distSys.id }),
  });
  await api(`/api/attendance/sessions/${s2Session.id}/override`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({ studentId: mehdiLogin.user.id, status: 'absent' }),
  });
  await api(`/api/attendance/sessions/${s2Session.id}/override`, {
    method: 'PUT',
    headers: benAliHeaders,
    body: JSON.stringify({ studentId: studentMap['etudiant.chalbi@eduflow.local'].id, status: 'absent' }),
  });
  await api(`/api/attendance/sessions/${s2Session.id}/close`, {
    method: 'POST',
    headers: benAliHeaders,
  });

  // Absence Justification: Mehdi submits justification for Session 1
  console.log('--> Submitting Absence Justifications...');
  await api('/api/attendance/justifications', {
    method: 'POST',
    headers: mehdiHeaders,
    body: JSON.stringify({
      sessionId: s1Session.id,
      reason: 'Certificat médical délivré par le Dr. Trabelsi suite à une hospitalisation d urgence.',
      fileKey: `justifications/${s1Session.id}/${mehdiLogin.user.id}/certificat_medical.pdf`,
      fileName: 'certificat_medical.pdf',
    }),
  });

  // Open an active session right now for live QR scanning demonstration!
  console.log('--> Opening an Active Session for Live Demo...');
  const activeSession = await api('/api/attendance/sessions', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({ subjectId: distSys.id }),
  });
  const qr = await api(`/api/attendance/sessions/${activeSession.id}/qr`, { headers: benAliHeaders });

  // 12. Course Q&A Forum
  console.log('--> Seeding Course Q&A Forum...');
  const q1 = await api(`/api/courses/${distSys.id}/forum`, {
    method: 'POST',
    headers: yassineHeaders,
    body: JSON.stringify({
      title: 'Comment configurer le dead-letter exchange (DLX) en local ?',
      content: "Bonjour Professeur, dans le TP 3, quelle est la directive RabbitMQ exacte pour déclarer l'argument x-dead-letter-exchange sur une file durable ?",
    }),
  });

  await api(`/api/courses/${distSys.id}/forum/${q1.id}/answers`, {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      content: "Bonjour Yassine, il faut passer { 'x-dead-letter-exchange': 'edu.dlx' } dans les arguments de declare_queue (ou assertQueue sous amqplib). Pensez aussi à déclarer la file edu.dead liée à cet échange.",
    }),
  });

  // 13. Submission Feedback Comment Thread
  console.log('--> Adding Feedback Comment on Submission...');
  await api(`/api/submissions/${sub1.submissionId}/comments`, {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      message: 'Excellent projet, félicitations pour le respect strict des invariants microservices.',
    }),
  });
  await api(`/api/submissions/${sub1.submissionId}/comments`, {
    method: 'POST',
    headers: yassineHeaders,
    body: JSON.stringify({
      message: 'Merci beaucoup Monsieur pour vos retours détaillés !',
    }),
  });

  // 14. 1-Click Teacher Intervention on At-Risk Student (Mehdi Ellouze)
  console.log('--> 1-Click Teacher Intervention on At-Risk Student...');
  await api('/api/risk/intervene', {
    method: 'POST',
    headers: benAliHeaders,
    body: JSON.stringify({
      student_id: mehdiLogin.user.id,
      subject_id: distSys.id,
      type: 'warning',
      message: 'Alerte académique : vos 2 absences consécutives et votre note au TP 1 compromettent la validation du module. Rendez-vous à mon bureau ce jeudi à 11h.',
    }),
  });

  console.log('==> SUCCESS: EduFlow Comprehensive Demo Seeder completed cleanly!');
  console.log(`Active QR Session ID: ${activeSession.id} (Token: ${qr.token}, expires in ${qr.expiresIn}s)`);
}

main().catch((err) => {
  console.error('Fatal error during seeding:', err);
  process.exit(1);
});
