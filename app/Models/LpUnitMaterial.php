<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LpUnitMaterial extends Model
{
    protected $table = 'lp_unit_materials';

    protected $fillable = [
        'unit_id',
        'title',
        'material_type',
        'content',
        'file_url',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
        ];
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(LpUnit::class, 'unit_id');
    }
}
