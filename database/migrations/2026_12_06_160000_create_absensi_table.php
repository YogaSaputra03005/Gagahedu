<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tabel absensi: satu baris per murid per tanggal dalam satu
     * kelas. status: hadir | izin | sakit | alpa. Hari yang belum
     * pernah disimpan tidak punya baris (dianggap belum dicatat,
     * bukan alpa).
     */
    public function up(): void
    {
        Schema::create('absensi', function (Blueprint $table) {
            $table->id();
            $table->foreignId('kelas_id')->constrained('kelas')->cascadeOnDelete();
            $table->foreignId('murid_id')->constrained('murid')->cascadeOnDelete();
            $table->date('tanggal');
            $table->string('status', 10);
            $table->timestamps();
            $table->unique(['kelas_id', 'murid_id', 'tanggal']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('absensi');
    }
};
