<?php
// REKONSTRUKSI untuk paket lokal Yoga (2026-12-11): berkas asli tidak ada
// di workspace Afif; ditulis ulang dari pemakaian di controller/frontend.
// Kalau Yoga/Afif punya berkas aslinya dari server, pakai yang asli.

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
  public function up(): void {
    Schema::create('sekolah', function (Blueprint $t) { $t->id(); $t->string('nama');
      $t->string('status_langganan',20)->default('belum'); $t->date('langganan_sampai')->nullable(); $t->timestamps(); });
    Schema::table('users', function (Blueprint $t) { $t->string('role',20)->default('guru');
      $t->foreignId('sekolah_id')->nullable()->constrained('sekolah')->nullOnDelete(); });
    Schema::create('kelas', function (Blueprint $t) { $t->id();
      $t->foreignId('guru_id')->constrained('users')->cascadeOnDelete();
      $t->string('nama_kelas'); $t->string('kode_kelas',20)->unique();
      $t->boolean('aktif')->default(true); $t->timestamps(); });
    Schema::create('bab', function (Blueprint $t) { $t->id();
      $t->foreignId('pemilik_id')->nullable()->constrained('users')->cascadeOnDelete();
      $t->unsignedTinyInteger('kelas'); $t->unsignedTinyInteger('semester')->default(1);
      $t->string('judul'); $t->unsignedInteger('urutan')->default(0); $t->timestamps(); });
    Schema::create('soal', function (Blueprint $t) { $t->id();
      $t->foreignId('bab_id')->nullable()->constrained('bab')->cascadeOnDelete();
      $t->unsignedTinyInteger('kelas'); $t->text('pertanyaan');
      $t->string('media')->nullable(); $t->string('gambar')->nullable();
      $t->json('pilihan'); $t->string('jawaban_benar'); $t->timestamps(); });
    Schema::create('hasil_sesi', function (Blueprint $t) { $t->id();
      $t->foreignId('kelas_id')->nullable()->constrained('kelas')->nullOnDelete();
      $t->foreignId('bab_id')->nullable()->constrained('bab')->nullOnDelete();
      $t->string('mode',20)->default('kuis'); $t->string('permainan',30)->nullable();
      $t->json('skor')->nullable(); $t->unsignedInteger('jumlah_benar')->default(0);
      $t->unsignedInteger('total_soal')->default(0); $t->timestamps(); });
  }
  public function down(): void {
    Schema::dropIfExists('hasil_sesi'); Schema::dropIfExists('soal');
    Schema::dropIfExists('bab'); Schema::dropIfExists('kelas');
    Schema::table('users', function (Blueprint $t) { $t->dropConstrainedForeignId('sekolah_id'); $t->dropColumn('role'); });
    Schema::dropIfExists('sekolah');
  }
};
