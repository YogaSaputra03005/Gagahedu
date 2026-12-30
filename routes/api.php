<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\AkunController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\GuruController;
use App\Http\Controllers\LinguaPlay\AdminController as LpAdminController;
use App\Http\Controllers\LinguaPlay\AuthController as LpAuthController;
use App\Http\Controllers\LinguaPlay\ParentController as LpParentController;
use App\Http\Controllers\LinguaPlay\PublicGameController as LpPublicGameController;
use App\Http\Controllers\LinguaPlay\SchoolController as LpSchoolController;
use App\Http\Controllers\LinguaPlay\TeacherController as LpTeacherController;
use App\Http\Controllers\PublikController;
use App\Http\Controllers\SekolahController;
use App\Http\Controllers\WaliController;
use Illuminate\Support\Facades\Route;


Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');

Route::get('/template/bab', [PublikController::class, 'templateBab']);
Route::get('/template/bank', [PublikController::class, 'templateBank']);
Route::get('/template/soal', [PublikController::class, 'templateSoal']);
Route::get('/kelas/{kode}', [PublikController::class, 'cekKelas'])->middleware('throttle:30,1');
Route::get('/bab/{id}/materi', [PublikController::class, 'materiBab'])->middleware('throttle:60,1');
Route::get('/kelas/{kode}/soal', [PublikController::class, 'soalKelas'])->middleware('throttle:60,1');
Route::post('/hasil', [PublikController::class, 'simpanHasil'])->middleware('throttle:30,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/saya', [AuthController::class, 'saya']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::post('/akun/ubah-nama', [AkunController::class, 'ubahNama']);
    Route::post('/akun/ubah-sandi', [AkunController::class, 'ubahSandi']);

    // Sekolah mengelola akun guru
    // Admin platform: kelola langganan semua sekolah
    Route::get('/admin/sekolah', [AdminController::class, 'sekolahIndex']);
    Route::post('/admin/sekolah', [AdminController::class, 'sekolahStore']);
    Route::put('/admin/sekolah/{id}', [AdminController::class, 'sekolahUpdate']);
    Route::delete('/admin/sekolah/{id}', [AdminController::class, 'sekolahDestroy']);
    Route::post('/admin/sekolah/{id}/reset-sandi', [AdminController::class, 'resetSandiSekolah']);

    // Wali murid: guru mengelola akunnya, wali membaca hasil anaknya
    Route::post('/guru/murid/{id}/wali', [GuruController::class, 'waliStore']);
    Route::post('/guru/wali-massal', [GuruController::class, 'waliMassal']);
    Route::delete('/guru/murid/{id}/wali', [GuruController::class, 'waliDestroy']);
    Route::post('/guru/murid/{id}/wali/reset-sandi', [GuruController::class, 'waliResetSandi']);
    Route::get('/wali/ringkasan', [WaliController::class, 'ringkasan']);
    Route::get('/sekolah/ringkasan', [SekolahController::class, 'ringkasan']);
    Route::get('/sekolah/rekap', [SekolahController::class, 'rekap']);
    Route::get('/sekolah/kelas', [SekolahController::class, 'indexKelas']);
    Route::get('/sekolah/guru', [SekolahController::class, 'indexGuru']);
    Route::post('/sekolah/guru', [SekolahController::class, 'storeGuru']);
    Route::delete('/sekolah/guru/{id}', [SekolahController::class, 'destroyGuru']);
    Route::post('/sekolah/guru/{id}/reset-sandi', [SekolahController::class, 'resetSandiGuru']);

    // Guru: kelas, kode, bab, soal, rekap
    Route::get('/guru/rekap', [GuruController::class, 'rekap']);
    Route::delete('/guru/hasil/{id}', [GuruController::class, 'hasilDestroy']);
    Route::put('/guru/hasil/{id}/murid', [GuruController::class, 'hasilUbahMurid']);
    Route::get('/guru/kelas', [GuruController::class, 'kelasSaya']);
    Route::post('/guru/kelas', [GuruController::class, 'buatKelas']);
    Route::put('/guru/kelas/{id}', [GuruController::class, 'kelasUpdate']);
    Route::post('/guru/kelas/{id}/promosi', [GuruController::class, 'kelasPromosi']);
    Route::post('/guru/kelas/{id}/samakan-absen', [GuruController::class, 'kelasSamakanAbsen']);
    Route::get('/guru/kelas/{id}/absensi', [GuruController::class, 'absensiIndex']);
    Route::post('/guru/kelas/{id}/absensi', [GuruController::class, 'absensiSimpan']);
    Route::get('/guru/kelas/{id}/absensi/rekap', [GuruController::class, 'absensiRekap']);
    Route::post('/guru/unggah-media', [GuruController::class, 'unggahMedia']);
    Route::get('/guru/cadangan', [GuruController::class, 'cadangan']);
    Route::post('/guru/cadangan/pulihkan', [GuruController::class, 'pulihkanCadangan']);
    Route::post('/guru/bab/{id}/duplikat', [GuruController::class, 'babDuplikat']);
    Route::get('/guru/bab-sekolah', [GuruController::class, 'babSekolah']);
    Route::post('/guru/bab/{id}/salin', [GuruController::class, 'babSalin']);
    Route::delete('/guru/kelas/{id}', [GuruController::class, 'hapusKelas']);
    Route::get('/guru/bank', [GuruController::class, 'bankSaya']);
    Route::post('/guru/kode/acak-ulang', [GuruController::class, 'acakKode']);
    Route::get('/guru/bab', [GuruController::class, 'babIndex']);
    Route::post('/guru/template/salin', [GuruController::class, 'salinTemplate']);
    Route::get('/guru/bab/{id}/materi', [GuruController::class, 'materiIndex']);
    Route::post('/guru/bab/{id}/materi', [GuruController::class, 'materiStore']);
    Route::delete('/guru/materi/{id}', [GuruController::class, 'materiDestroy']);
    Route::post('/guru/bab', [GuruController::class, 'babStore']);
    Route::put('/guru/bab/{id}', [GuruController::class, 'babUpdate']);
    Route::delete('/guru/bab/{id}', [GuruController::class, 'babDestroy']);
    Route::get('/guru/murid', [GuruController::class, 'muridIndex']);
    Route::post('/guru/murid', [GuruController::class, 'muridStore']);
    Route::put('/guru/murid/{id}', [GuruController::class, 'muridUpdate']);
    Route::post('/guru/murid-massal', [GuruController::class, 'muridMassal']);
    Route::delete('/guru/murid/{id}', [GuruController::class, 'muridDestroy']);
    Route::get('/guru/soal', [GuruController::class, 'soalIndex']);
    Route::post('/guru/soal', [GuruController::class, 'soalStore']);
    Route::put('/guru/soal/{id}', [GuruController::class, 'soalUpdate']);
    Route::delete('/guru/soal/{id}', [GuruController::class, 'soalDestroy']);
});

// Integrasi LinguaPlay (Bahasa Inggris) — berbagi akun, role, kelas, murid, & absensi GagahEdu,
// dengan sistem penilaian & peringkat terpisah per game (Opsi B).
Route::prefix('linguaplay')->group(function (): void {
    Route::get('/me', [LpAuthController::class, 'me']);
    Route::post('/login', [LpAuthController::class, 'login'])->middleware('throttle:15,1');

    Route::get('/template/bank', [LpPublicGameController::class, 'templateBank']);
    Route::get('/classrooms/{code}', [LpPublicGameController::class, 'checkClassroom'])->middleware('throttle:30,1');
    Route::post('/sessions', [LpPublicGameController::class, 'storeSession'])->middleware('throttle:40,1');

    Route::middleware('auth:sanctum')->group(function (): void {
        Route::post('/logout', [LpAuthController::class, 'logout']);
        Route::post('/account/profile', [LpAuthController::class, 'updateProfile']);
        Route::post('/account/password', [LpAuthController::class, 'updatePassword']);

        Route::get('/admin/schools', [LpAdminController::class, 'schoolsIndex']);
        Route::post('/admin/schools', [LpAdminController::class, 'schoolsStore']);
        Route::put('/admin/schools/{id}', [LpAdminController::class, 'schoolsUpdate']);
        Route::post('/admin/schools/{id}/reset-password', [LpAdminController::class, 'schoolsResetPassword']);
        Route::delete('/admin/schools/{id}', [LpAdminController::class, 'schoolsDestroy']);

        Route::get('/school/overview', [LpSchoolController::class, 'overview']);
        Route::post('/school/teachers', [LpSchoolController::class, 'teachersStore']);
        Route::post('/school/teachers/{id}/reset-password', [LpSchoolController::class, 'teachersResetPassword']);
        Route::delete('/school/teachers/{id}', [LpSchoolController::class, 'teachersDestroy']);

        Route::get('/teacher/dashboard', [LpTeacherController::class, 'dashboard']);
        Route::post('/teacher/classrooms', [LpTeacherController::class, 'classroomsStore']);
        Route::put('/teacher/classrooms/{id}', [LpTeacherController::class, 'classroomsUpdate']);
        Route::post('/teacher/classrooms/{id}/regenerate-code', [LpTeacherController::class, 'classroomsRegenerateCode']);
        Route::post('/teacher/classrooms/{id}/promote', [LpTeacherController::class, 'classroomsPromote']);
        Route::delete('/teacher/classrooms/{id}', [LpTeacherController::class, 'classroomsDestroy']);

        Route::post('/teacher/units/copy-template', [LpTeacherController::class, 'copyTemplate']);
        Route::get('/teacher/school-units', [LpTeacherController::class, 'schoolUnitsIndex']);
        Route::post('/teacher/school-units/{id}/copy', [LpTeacherController::class, 'copySchoolUnit']);
        Route::post('/teacher/units', [LpTeacherController::class, 'unitsStore']);
        Route::put('/teacher/units/{id}', [LpTeacherController::class, 'unitsUpdate']);
        Route::post('/teacher/units/{id}/duplicate', [LpTeacherController::class, 'unitsDuplicate']);
        Route::delete('/teacher/units/{id}', [LpTeacherController::class, 'unitsDestroy']);

        Route::post('/teacher/units/{unitId}/materials', [LpTeacherController::class, 'materialsStore']);
        Route::delete('/teacher/materials/{id}', [LpTeacherController::class, 'materialsDestroy']);

        Route::post('/teacher/units/{unitId}/questions', [LpTeacherController::class, 'questionsStore']);
        Route::put('/teacher/questions/{id}', [LpTeacherController::class, 'questionsUpdate']);
        Route::delete('/teacher/questions/{id}', [LpTeacherController::class, 'questionsDestroy']);

        Route::get('/teacher/classrooms/{classroomId}/students', [LpTeacherController::class, 'studentsIndex']);
        Route::post('/teacher/classrooms/{classroomId}/students', [LpTeacherController::class, 'studentsStore']);
        Route::post('/teacher/classrooms/{classroomId}/students/reorder-roll', [LpTeacherController::class, 'studentsReorderRoll']);
        Route::put('/teacher/students/{id}', [LpTeacherController::class, 'studentsUpdate']);
        Route::delete('/teacher/students/{id}', [LpTeacherController::class, 'studentsDestroy']);

        Route::post('/teacher/students/{studentId}/parent', [LpTeacherController::class, 'parentStore']);
        Route::post('/teacher/classrooms/{classroomId}/parents-bulk', [LpTeacherController::class, 'parentsBulk']);
        Route::post('/teacher/students/{studentId}/parent/reset-password', [LpTeacherController::class, 'parentResetPassword']);
        Route::delete('/teacher/students/{studentId}/parent', [LpTeacherController::class, 'parentDestroy']);

        Route::put('/teacher/sessions/{id}/reassign', [LpTeacherController::class, 'sessionsReassign']);
        Route::delete('/teacher/sessions/{id}', [LpTeacherController::class, 'sessionsDestroy']);

        Route::get('/teacher/classrooms/{classroomId}/attendances', [LpTeacherController::class, 'attendancesIndex']);
        Route::post('/teacher/classrooms/{classroomId}/attendances', [LpTeacherController::class, 'attendancesStore']);

        Route::get('/teacher/backup', [LpTeacherController::class, 'backupExport']);
        Route::post('/teacher/backup/restore', [LpTeacherController::class, 'backupRestore']);

        Route::get('/parent/summary', [LpParentController::class, 'summary']);
    });
});
