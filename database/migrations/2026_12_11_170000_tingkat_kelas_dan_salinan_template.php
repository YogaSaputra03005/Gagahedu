<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tingkat (1-6) pada rombel kelas: menentukan bab Belajar
     * Interaktif yang ditawarkan dan tingkat template yang disalin
     * ke akun guru. Kelas lama tingkatnya kosong sampai gurunya
     * mengisi di menu Kelas.
     *
     * bab.sumber_template_id menandai salinan template (asal bab
     * template-nya); unik per pemilik supaya salinan tidak pernah
     * ganda. Tabel salinan_template adalah penanda "tingkat ini
     * sudah pernah disalin ke guru ini" — guru yang menghapus
     * salinannya tidak akan disalin ulang diam-diam.
     */
    public function up(): void
    {
        if (!Schema::hasColumn('kelas', 'tingkat')) {
            Schema::table('kelas', function (Blueprint $table) {
                $table->unsignedTinyInteger('tingkat')->nullable();
            });
        }
        if (!Schema::hasColumn('bab', 'sumber_template_id')) {
            Schema::table('bab', function (Blueprint $table) {
                $table->unsignedBigInteger('sumber_template_id')->nullable()->index();
                $table->unique(['pemilik_id', 'sumber_template_id'], 'bab_pemilik_sumber_unik');
            });
        }
        if (!Schema::hasTable('salinan_template')) {
            Schema::create('salinan_template', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('guru_id')->index();
                $table->unsignedTinyInteger('tingkat');
                $table->timestamps();
                $table->unique(['guru_id', 'tingkat']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('salinan_template');
        if (Schema::hasColumn('bab', 'sumber_template_id')) {
            Schema::table('bab', function (Blueprint $table) {
                $table->dropUnique('bab_pemilik_sumber_unik');
                $table->dropColumn('sumber_template_id');
            });
        }
        if (Schema::hasColumn('kelas', 'tingkat')) {
            Schema::table('kelas', function (Blueprint $table) {
                $table->dropColumn('tingkat');
            });
        }
    }
};
