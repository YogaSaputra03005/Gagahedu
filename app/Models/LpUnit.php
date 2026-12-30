<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class LpUnit extends Model
{
    protected $table = 'lp_units';

    protected $fillable = [
        'owner_id',
        'kelas_id',
        'grade',
        'semester',
        'level',
        'title',
        'subtitle',
        'theme_color',
        'icon_key',
        'video_url',
        'summary_notes',
        'sort_order',
        'is_locked',
    ];

    protected function casts(): array
    {
        return [
            'grade' => 'integer',
            'semester' => 'integer',
            'sort_order' => 'integer',
            'is_locked' => 'boolean',
        ];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function kelas(): BelongsTo
    {
        return $this->belongsTo(Kelas::class, 'kelas_id');
    }

    public function questions(): HasMany
    {
        return $this->hasMany(LpQuestion::class, 'unit_id')
            ->orderBy('sort_order')
            ->orderBy('id');
    }

    public function materials(): HasMany
    {
        return $this->hasMany(LpUnitMaterial::class, 'unit_id')
            ->orderBy('sort_order')
            ->orderBy('id');
    }
}
