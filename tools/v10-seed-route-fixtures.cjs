// Test data only: force loopback emulator hosts before initializing Firebase.

const {initializeApp,deleteApp,getApp}=require('firebase-admin/app');const {getFirestore,Timestamp}=require('firebase-admin/firestore');
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8080';initializeApp({projectId:'noahxdm-eip'});
(async()=>{ const db=getFirestore(); const now=Timestamp.now();const date=s=>Timestamp.fromDate(new Date(s));
await db.doc('evaluationCycles/v10-cycle').set({name:'本機設計驗證週期',type:'H2',year:2026,startDate:date('2026-07-01'),deadline:date('2026-12-31'),status:'active',totalAssignments:2,completedAssignments:1,createdBy:'v10-admin',createdAt:now});
await db.doc('evaluationAssignments/v10-done').set({cycleId:'v10-cycle',evaluatorUid:'v10-admin',evaluateeUid:'v10-colleague',status:'completed',createdAt:now,completedAt:now});
await db.doc('evaluationAssignments/v10-pending').set({cycleId:'v10-cycle',evaluatorUid:'v10-admin',evaluateeUid:'v10-admin',status:'pending',createdAt:now});
await db.doc('evaluationForms/v10-form').set({assignmentId:'v10-done',cycleId:'v10-cycle',evaluatorUid:'v10-admin',evaluateeUid:'v10-colleague',submittedAt:now,scores:Object.fromEntries(Array.from({length:10},(_,i)=>['q'+(i+1),7])),feedbacks:{q1:'合成測試資料：能清楚說明問題並協助團隊溝通。'},overallComment:'這是本機合成的評語，用於驗證長內容閱讀、換行、捲動及唯讀預覽。',anomalyFlags:{reciprocalHighScore:false,outlierEvaluator:false}});
await db.doc('userAttributeSnapshots/v10-snapshot').set({cycleId:'v10-cycle',userId:'v10-admin',jobRank:'M',status:'preview',computedAt:now,validEvaluatorCount:3,attributes:{EXE:7,INS:6,ADP:7,COL:8,STB:5,INN:7},totalScore:40,careerArchetypes:[],overallComments:['本機合成資料，僅用於設計驗證。'],feedbackInsights:[]});
await db.doc('subsidyApplications/v10-subsidy').set({userId:'v10-admin',type:3,status:'pending',applicationDate:date('2026-11-17'),createdAt:now,updatedAt:now,content:'本機測試：專業進修課程',invoiceAmount:1200});
await db.doc('mealSubsidies/2026-11-17').set({date:date('2026-11-17'),dayOfWeek:2,meals:[{userId:'v10-admin',orderContent:'本機測試午餐',amount:120}],dailyTotal:120,userIds:['v10-admin'],createdAt:now,updatedAt:now});
await db.doc('userMealStats/v10-admin_2026-11').set({userId:'v10-admin',yearMonth:'2026-11',totalAmount:120,mealCount:1,details:[{date:'2026-11-17',amount:120}],updatedAt:now});
console.log('Local evaluation, subsidy and meal fixtures ready');await deleteApp(getApp());})();
