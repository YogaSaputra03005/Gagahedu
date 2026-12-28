<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tabel materi: berkas bahan ajar per bab (poin 14/19 revisi
     * dosen). tipe: 'pdf' dan 'gambar' tampil di penampil materi;
     * 'lampiran' (PPT/PPTX) hanya bisa diunduh. Berkas fisiknya
     * disimpan di folder publik 'materi', kolom berkas hanya
     * menyimpan nama berkasnya.
     */
    public function up(): void
    {
        Schema::create('materi', function (Blueprint $table) {
            $table->id();
            $table->foreignId('bab_id')->constrained('bab')->cascadeOnDelete();
            $table->string('judul');
            $table->string('berkas');
            $table->string('tipe', 20);
            $table->unsignedBigInteger('ukuran')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('materi');
    }
};
