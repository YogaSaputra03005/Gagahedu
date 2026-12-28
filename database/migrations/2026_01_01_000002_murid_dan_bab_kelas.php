<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Murid: daftar nama anak di dalam satu kelas (rombel) milik guru.
        Schema::create('murid', function (Blueprint $table) {
            $table->id();
            $table->foreignId('kelas_id')->constrained('kelas')->cascadeOnDelete();
            $table->string('nama');
            $table->timestamps();
        });

        // Bab guru bisa khusus untuk satu rombel (kelas_id terisi)
        // atau umum untuk semua kelas guru itu (kelas_id kosong).
        Schema::table('bab', function (Blueprint $table) {
            $table->foreignId('kelas_id')->nullable()->constrained('kelas')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('bab', function (Blueprint $table) {
            $table->dropConstrainedForeignId('kelas_id');
        });
        Schema::dropIfExists('murid');
    }
};
