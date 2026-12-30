<?php

namespace Tests\Feature;

use App\Models\HasilSesi;
use App\Models\Kelas;
use App\Models\Murid;
use App\Models\Sekolah;
use App\Models\User;
use Database\Seeders\LinguaPlayTemplateSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class LinguaPlayIntegrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_template_bank_and_unified_classroom_code_flow(): void
    {
        $this->seed(LinguaPlayTemplateSeeder::class);

        $this->getJson('/api/linguaplay/template/bank')
            ->assertOk()
            ->assertJsonCount(6, 'units');

        $sekolah = Sekolah::create([
            'nama' => 'SD Nusantara Gagah',
            'status_langganan' => 'aktif',
            'langganan_sampai' => now()->addMonths(6)->toDateString(),
        ]);

        $guru = User::create([
            'name' => 'Ms. Rina',
            'email' => 'rina@gagahedu.test',
            'password' => Hash::make('password123'),
            'role' => 'guru',
            'sekolah_id' => $sekolah->id,
        ]);

        $kelas = Kelas::create([
            'guru_id' => $guru->id,
            'nama_kelas' => 'Kelas 4A',
            'tingkat' => 4,
            'kode_kelas' => '4829',
            'aktif' => true,
        ]);

        $budi = Murid::create([
            'kelas_id' => $kelas->id,
            'nama' => 'Budi Pratama',
            'nomor_absen' => 1,
        ]);

        // Same GagahEdu kode_kelas works on both GagahEdu and LinguaPlay endpoints.
        $this->getJson('/api/kelas/4829')
            ->assertOk()
            ->assertJsonPath('kelas.kode_kelas', '4829');

        $lpClass = $this->getJson('/api/linguaplay/classrooms/4829');
        $lpClass->assertOk()
            ->assertJsonPath('classroom.class_code', '4829')
            ->assertJsonPath('students.0.name', 'Budi Pratama');

        $unitId = $lpClass->json('units.0.id');

        $this->postJson('/api/linguaplay/sessions', [
            'class_code' => '4829',
            'student_id' => $budi->id,
            'unit_id' => $unitId,
            'unit_title' => 'Family & Daily Routines',
            'game_type' => 'sentence',
            'correct_count' => 4,
            'total_questions' => 4,
            'score_points' => 440,
            'details' => [
                ['q' => null, 'en' => 'I wake up at six', 'id_text' => 'Saya bangun tidur pada pukul enam', 'ok' => true],
            ],
        ])->assertCreated();

        $this->assertDatabaseHas('lp_game_sessions', [
            'kelas_id' => $kelas->id,
            'murid_id' => $budi->id,
            'game_type' => 'sentence',
            'correct_count' => 4,
        ]);

        // Expired school locks both games.
        $sekolah->update(['status_langganan' => 'habis']);
        $this->getJson('/api/linguaplay/classrooms/4829')->assertForbidden();
        $this->getJson('/api/kelas/4829')->assertForbidden();
    }

    public function test_option_b_separate_scoring_and_ranking_per_game_with_unified_roles(): void
    {
        $this->seed(LinguaPlayTemplateSeeder::class);

        $admin = User::create([
            'name' => 'Admin GagahEdu',
            'email' => 'admin@gagahedu.test',
            'password' => Hash::make('password123'),
            'role' => 'admin',
        ]);

        // Admin creates & activates school via LinguaPlay unified endpoint.
        $schoolRes = $this->actingAs($admin, 'sanctum')
            ->postJson('/api/linguaplay/admin/schools', [
                'school_name' => 'SD Harapan Bersama',
                'operator_name' => 'Pak Hendra',
                'email' => 'sekolah@harapan.test',
                'password' => 'password123',
            ])->assertCreated();

        $schoolId = $schoolRes->json('id');

        $this->actingAs($admin, 'sanctum')
            ->putJson("/api/linguaplay/admin/schools/{$schoolId}", [
                'subscription_status' => 'active',
                'subscription_until' => now()->addYear()->toDateString(),
            ])
            ->assertOk()
            ->assertJsonPath('is_active', true);

        $schoolUser = User::where('email', 'sekolah@harapan.test')->firstOrFail();
        $this->assertSame('sekolah', $schoolUser->role);

        // School creates teacher & classroom (stored in GagahEdu users + kelas tables).
        $teacherRes = $this->actingAs($schoolUser, 'sanctum')
            ->postJson('/api/linguaplay/school/teachers', [
                'name' => 'Bu Sari',
                'email' => 'guru@harapan.test',
                'password' => 'password123',
                'classroom_name' => 'Kelas 4B',
                'grade' => 4,
            ])->assertCreated();

        $teacher = User::where('email', 'guru@harapan.test')->firstOrFail();
        $this->assertSame('guru', $teacher->role);

        $kelas = Kelas::where('guru_id', $teacher->id)->firstOrFail();

        // Teacher adds 2 students (Budi & Sari).
        $this->actingAs($teacher, 'sanctum')
            ->postJson("/api/linguaplay/teacher/classrooms/{$kelas->id}/students", [
                'names_text' => "Budi\nSari",
            ])->assertCreated();

        $budi = Murid::where('kelas_id', $kelas->id)->where('nama', 'Budi')->firstOrFail();
        $sari = Murid::where('kelas_id', $kelas->id)->where('nama', 'Sari')->firstOrFail();

        // Teacher creates parent account for Budi (stored with GagahEdu role 'wali').
        $this->actingAs($teacher, 'sanctum')
            ->postJson("/api/linguaplay/teacher/students/{$budi->id}/parent", [
                'email' => 'wali.budi@harapan.test',
            ])->assertCreated();

        $waliBudi = User::where('email', 'wali.budi@harapan.test')->firstOrFail();
        $this->assertSame('wali', $waliBudi->role);
        $this->assertSame($budi->id, $waliBudi->murid_id);

        // Shared attendance recorded via LinguaPlay lands in GagahEdu absensi table.
        $this->actingAs($teacher, 'sanctum')
            ->postJson("/api/linguaplay/teacher/classrooms/{$kelas->id}/attendances", [
                'date' => now()->toDateString(),
                'entries' => [
                    ['student_id' => $budi->id, 'status' => 'hadir'],
                    ['student_id' => $sari->id, 'status' => 'izin'],
                ],
            ])->assertOk();

        // OPTION B SCORING TEST:
        // In LinguaPlay (English): Budi gets 100% (#1), Sari gets 50% (#2).
        $this->postJson('/api/linguaplay/sessions', [
            'class_code' => $kelas->kode_kelas,
            'student_id' => $budi->id,
            'unit_title' => 'Family & Daily Routines',
            'game_type' => 'vocab',
            'correct_count' => 4,
            'total_questions' => 4,
            'score_points' => 400,
        ])->assertCreated();

        $this->postJson('/api/linguaplay/sessions', [
            'class_code' => $kelas->kode_kelas,
            'student_id' => $sari->id,
            'unit_title' => 'Family & Daily Routines',
            'game_type' => 'vocab',
            'correct_count' => 2,
            'total_questions' => 4,
            'score_points' => 200,
        ])->assertCreated();

        // In GagahEdu (General): Sari gets 100% (#1), Budi gets 50% (#2).
        HasilSesi::create([
            'kelas_id' => $kelas->id,
            'murid_id' => $budi->id,
            'bab_judul' => 'Bab 1: Pecahan',
            'mode' => 'kuis',
            'jumlah_benar' => 5,
            'total_soal' => 10,
        ]);

        HasilSesi::create([
            'kelas_id' => $kelas->id,
            'murid_id' => $sari->id,
            'bab_judul' => 'Bab 1: Pecahan',
            'mode' => 'kuis',
            'jumlah_benar' => 10,
            'total_soal' => 10,
        ]);

        // Verify Option B on LinguaPlay Parent Summary: strictly separate accuracy & rank!
        $this->actingAs($waliBudi, 'sanctum')
            ->getJson('/api/linguaplay/parent/summary')
            ->assertOk()
            ->assertJsonPath('scoring_mode', 'separate_per_game')
            ->assertJsonPath('stats.accuracy', 100)
            ->assertJsonPath('stats.rank', 1)
            ->assertJsonPath('gagahedu.stats.accuracy', 50)
            ->assertJsonPath('gagahedu.stats.rank', 2)
            ->assertJsonPath('attendance.hadir', 1);

        // Verify Option B on GagahEdu /api/wali/ringkasan: GagahEdu score pure + separate linguaplay block!
        $this->actingAs($waliBudi, 'sanctum')
            ->getJson('/api/wali/ringkasan')
            ->assertOk()
            ->assertJsonPath('scoring_mode', 'separate_per_game')
            ->assertJsonPath('persen', 50)
            ->assertJsonPath('peringkat', 2)
            ->assertJsonPath('linguaplay.stats.accuracy', 100)
            ->assertJsonPath('linguaplay.stats.rank', 1);

        // Verify Option B on Teacher Dashboard: separate rankings per game!
        $this->actingAs($teacher, 'sanctum')
            ->getJson('/api/linguaplay/teacher/dashboard')
            ->assertOk()
            ->assertJsonPath('scoring_mode', 'separate_per_game')
            ->assertJsonPath('linguaplay_rankings.0.name', 'Budi')
            ->assertJsonPath('linguaplay_rankings.0.rank', 1)
            ->assertJsonPath('gagahedu_scores.rankings.0.name', 'Sari')
            ->assertJsonPath('gagahedu_scores.rankings.0.rank', 1);
    }

    public function test_home_includes_game_picker_and_linguaplay_route_loads(): void
    {
        $this->get('/')
            ->assertOk()
            ->assertSee('/gagahedu-hub.js', false);

        $this->get('/linguaplay')
            ->assertOk()
            ->assertSee('LinguaPlay')
            ->assertSee('src="/build/assets/', false)
            ->assertDontSee('workers.dev/build/assets/', false);
    }
}
