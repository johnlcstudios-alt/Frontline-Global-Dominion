# Runtime Asset Inventory — Iron Horizon

Generated: 2026-12-23T04:28:35.515Z

**Totals:** 59 unit definitions, 39 faction building instances, 26 unit category/model-type combinations.
**Model source:** `src/battlefield/modelBuilder.ts`. Geometry is procedurally assembled at runtime; no external GLB registry or explicit LOD registry was found.

## Audit findings

- Shared unit archetypes across factions: 20. See the table below; faction palette and attachment differences do not alone prove silhouette uniqueness.
- Silhouette, grayscale, turntable, and camera-distance checks are not automated by this inventory and need rendered review captures.
- Weapons use faction/unit weapon definitions; model components are assembled in the model builder rather than stored as separate weapon assets.

| Faction | Category | ID | Display name | Model type | Weapon | Current animation/features |
|---|---|---|---|---|---|---|
| Helios Defense Alliance | infantry | `helios_rifle` | Vanguard Rifle | `rifle` | h_rifle | procedural limb swing / weapon pose |
| Helios Defense Alliance | infantry | `helios_at` | Vector AT | `at_inf` | h_at | procedural limb swing / weapon pose |
| Helios Defense Alliance | infantry | `helios_aa` | Skywatch Trooper | `aa_inf` | h_sam | procedural limb swing / weapon pose |
| Helios Defense Alliance | infantry | `helios_recon` | Pathfinder Recon | `recon` | h_dsm | procedural limb swing / weapon pose |
| Helios Defense Alliance | infantry | `helios_engineer` | Field Engineer | `engineer` | — | procedural limb swing / weapon pose; repair role |
| Helios Defense Alliance | infantry | `helios_specops` | Specter Operative | `specops` | h_pulse_s | procedural limb swing / weapon pose |
| Helios Defense Alliance | vehicle | `helios_supply` | Logistics Hauler | `supply_truck` | — | procedural heading / turret / recoil; role-specific parts vary |
| Helios Defense Alliance | vehicle | `helios_ifv` | Aegis IFV | `ifv` | h_auto | procedural heading / turret / recoil; role-specific parts vary; transport capacity |
| Helios Defense Alliance | vehicle | `helios_mbt` | Paladin MBT | `mbt` | h_mbt_w | procedural heading / turret / recoil; role-specific parts vary |
| Helios Defense Alliance | vehicle | `helios_missile` | Lance Missile Carrier | `missile_car` | h_lance | procedural heading / turret / recoil; role-specific parts vary |
| Helios Defense Alliance | vehicle | `helios_ew` | Mirage EW Vehicle | `radar_ew` | h_emp | procedural heading / turret / recoil; role-specific parts vary |
| Helios Defense Alliance | vehicle | `helios_heavy` | Hyperion Assault | `heavy_mbt` | h_rail | procedural heading / turret / recoil; role-specific parts vary |
| Helios Defense Alliance | vehicle | `helios_skyguard` | Skyguard Mobile Interceptor | `mobile_aa` | h_skyguard | procedural heading / turret / recoil; role-specific parts vary |
| Helios Defense Alliance | aircraft | `helios_drone` | Wasp Recon Drone | `drone` | h_d_mg | procedural heading / turret / recoil; role-specific parts vary; flight rig; main/tail rotor |
| Helios Defense Alliance | aircraft | `helios_heli` | Valkyrie Gunship | `helicopter` | h_h_rk | procedural heading / turret / recoil; role-specific parts vary; flight rig; main/tail rotor |
| Helios Defense Alliance | aircraft | `helios_fighter` | Apex Strike Fighter | `fighter` | h_jet_m | procedural heading / turret / recoil; role-specific parts vary; flight rig |
| Helios Defense Alliance | aircraft | `helios_bomber` | Stratosphere Bomber | `bomber` | h_bmb | procedural heading / turret / recoil; role-specific parts vary; flight rig |
| Helios Defense Alliance | naval | `helios_gunboat` | Aegis Patrol Boat | `naval_gunboat` | h_gb_w | procedural heading / turret / recoil; role-specific parts vary |
| Helios Defense Alliance | naval | `helios_frigate` | Trident Missile Frigate | `naval_frigate` | h_fr_w | procedural heading / turret / recoil; role-specific parts vary |
| Helios Defense Alliance | building | `helios_power` | Fusion Cell | `power` | — | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_supply_depot` | Logistics Hub | `supply_depot` | — | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_refinery` | Fuel Synthesiser | `refinery` | — | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_barracks` | Aegis Barracks | `barracks` | — | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_factory` | Armor Foundry | `factory` | — | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_hangar` | Aero Wing Pad | `hangar` | — | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_radar` | SATCOM Array | `radar` | — | radar rotation; rotating radar |
| Helios Defense Alliance | building | `helios_tech_center` | Cyber Lab | `tech_center` | — | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_repair_bay` | Service Drone Bay | `repair_bay` | — | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_bunker` | Aegis Pillbox | `bunker` | helios_bunker_w | construction scale / damage state;  |
| Helios Defense Alliance | building | `helios_turret` | Pulse Turret | `turret` | helios_turret_w | turret tracking; aiming turret |
| Helios Defense Alliance | building | `helios_aa_battery` | Skyguard SAM | `aa_battery` | helios_sam_w | turret tracking; aiming turret |
| Helios Defense Alliance | building | `helios_superweapon` | Aegis Orbital Lens | `superweapon` | — | emitter rotation/charge; charging emitter |
| Iron Pact Directorate | infantry | `iron_rifle` | Conscript Rifle | `rifle` | i_ak | procedural limb swing / weapon pose |
| Iron Pact Directorate | infantry | `iron_heavy_inf` | Heavy Assault | `heavy_inf` | i_hmg | procedural limb swing / weapon pose |
| Iron Pact Directorate | infantry | `iron_at` | RPG Trooper | `at_inf` | i_rpg | procedural limb swing / weapon pose |
| Iron Pact Directorate | infantry | `iron_aa` | Manpad Gunner | `aa_inf` | i_manpad | procedural limb swing / weapon pose |
| Iron Pact Directorate | infantry | `iron_engineer` | Combat Sapper | `engineer` | — | procedural limb swing / weapon pose; repair role |
| Iron Pact Directorate | infantry | `iron_shock` | Shock Trooper | `specops` | i_flame | procedural limb swing / weapon pose |
| Iron Pact Directorate | vehicle | `iron_supply` | Hauler Rig | `supply_truck` | — | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | vehicle | `iron_recon` | Scout BRDM | `scout` | i_brdm_w | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | vehicle | `iron_apc` | BTR Bastion | `apc` | i_apc_w | procedural heading / turret / recoil; role-specific parts vary; transport capacity |
| Iron Pact Directorate | vehicle | `iron_mbt` | Colossus MBT | `mbt` | i_mbt_w | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | vehicle | `iron_aa_veh` | Tunguska Flak | `mobile_aa` | i_flak_m | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | vehicle | `iron_shorad` | Palisade Short-Range Air Defence | `mobile_aa` | i_shorad | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | vehicle | `iron_artillery` | Titan Howitzer | `artillery` | i_how | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | vehicle | `iron_mlrs` | Volcano MLRS | `mlrs` | i_mlrs_w | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | vehicle | `iron_siege` | Dreadnought Siege | `heavy_mbt` | i_siege_w | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | aircraft | `iron_drone` | Cinder Spotter | `drone` | — | procedural heading / turret / recoil; role-specific parts vary; flight rig; main/tail rotor |
| Iron Pact Directorate | aircraft | `iron_gunship` | Vulture Gunship | `gunship` | i_gun_w | procedural heading / turret / recoil; role-specific parts vary; flight rig; main/tail rotor |
| Iron Pact Directorate | aircraft | `iron_fighter` | MiG-X Striker | `fighter` | i_jet_w | procedural heading / turret / recoil; role-specific parts vary; flight rig |
| Iron Pact Directorate | aircraft | `iron_bomber` | Hammer Bomber | `bomber` | i_bmb | procedural heading / turret / recoil; role-specific parts vary; flight rig |
| Iron Pact Directorate | naval | `iron_gunboat` | Bulwark Gunboat | `naval_gunboat` | i_gb_w | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | naval | `iron_frigate` | Kronos Siege Destroyer | `naval_frigate` | i_fr_w | procedural heading / turret / recoil; role-specific parts vary |
| Iron Pact Directorate | building | `iron_pact_power` | Coal Reactor | `power` | — | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_supply_depot` | Freight Depot | `supply_depot` | — | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_refinery` | Heavy Refinery | `refinery` | — | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_barracks` | Shock Barracks | `barracks` | — | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_factory` | Tank Works | `factory` | — | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_hangar` | Strike Airfield | `hangar` | — | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_radar` | Iron Dish | `radar` | — | radar rotation; rotating radar |
| Iron Pact Directorate | building | `iron_pact_tech_center` | War Ministry | `tech_center` | — | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_repair_bay` | Gantry Yard | `repair_bay` | — | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_bunker` | Concrete Bunker | `bunker` | helios_bunker_w | construction scale / damage state;  |
| Iron Pact Directorate | building | `iron_pact_turret` | Bastion Cannon | `turret` | iron_turret_w | turret tracking; aiming turret |
| Iron Pact Directorate | building | `iron_pact_aa_battery` | Flak Tower | `aa_battery` | iron_flak_w | turret tracking; aiming turret |
| Iron Pact Directorate | building | `iron_pact_superweapon` | Krakatoa Siege Battery | `superweapon` | — | emitter rotation/charge; charging emitter |
| Meridian Liberation Front | infantry | `mer_militia` | Militia Fighter | `rifle` | m_rif | procedural limb swing / weapon pose |
| Meridian Liberation Front | infantry | `mer_at` | AT Operative | `at_inf` | m_rpg | procedural limb swing / weapon pose |
| Meridian Liberation Front | infantry | `mer_aa` | Stinger Scout | `aa_inf` | m_sam | procedural limb swing / weapon pose |
| Meridian Liberation Front | infantry | `mer_scout_inf` | Desert Scout | `recon` | m_sn | procedural limb swing / weapon pose |
| Meridian Liberation Front | infantry | `mer_engineer` | Tinkerer | `engineer` | — | procedural limb swing / weapon pose; repair role |
| Meridian Liberation Front | infantry | `mer_saboteur` | EMP Saboteur | `specops` | m_emp | procedural limb swing / weapon pose |
| Meridian Liberation Front | infantry | `mer_demo` | Demolition Cell | `heavy_inf` | m_demo | procedural limb swing / weapon pose |
| Meridian Liberation Front | vehicle | `mer_supply` | Salvage Truck | `supply_truck` | — | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | vehicle | `mer_technical` | Dune Technical | `technical` | m_tech_w | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | vehicle | `mer_scout` | Nomad Buggy | `scout` | m_buggy_w | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | vehicle | `mer_missile` | Jackal Rocket Truck | `missile_car` | m_rk_t | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | vehicle | `mer_armor` | Scrap Bastion Tank | `mbt` | m_tank_w | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | vehicle | `mer_artillery` | Mortar Carrier | `artillery` | m_art_w | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | vehicle | `mer_atgm` | Dustcat Tank-Hunter | `missile_car` | m_dustcat | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | aircraft | `mer_drone` | Hornet Drone | `drone` | m_d_w | procedural heading / turret / recoil; role-specific parts vary; flight rig; main/tail rotor |
| Meridian Liberation Front | aircraft | `mer_heli` | Kestrel Chopper | `helicopter` | m_h_w | procedural heading / turret / recoil; role-specific parts vary; flight rig; main/tail rotor |
| Meridian Liberation Front | aircraft | `mer_fighter` | Corsair Prop-Jet | `fighter` | m_f_w | procedural heading / turret / recoil; role-specific parts vary; flight rig |
| Meridian Liberation Front | naval | `mer_gunboat` | Corsair Skiff | `naval_gunboat` | m_gb_w | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | naval | `mer_frigate` | Vanguard Corvette | `naval_frigate` | m_fr_w | procedural heading / turret / recoil; role-specific parts vary |
| Meridian Liberation Front | building | `meridian_power` | Field Generator | `power` | — | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_supply_depot` | Black Market | `supply_depot` | — | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_refinery` | Salvage Rig | `refinery` | — | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_barracks` | Training Camp | `barracks` | — | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_factory` | Motor Pool | `factory` | — | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_hangar` | Bush Airstrip | `hangar` | — | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_radar` | Signal Mast | `radar` | — | radar rotation; rotating radar |
| Meridian Liberation Front | building | `meridian_tech_center` | Field Workshop | `tech_center` | — | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_repair_bay` | Scrap Garage | `repair_bay` | — | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_bunker` | Sandbag Nest | `bunker` | helios_bunker_w | construction scale / damage state;  |
| Meridian Liberation Front | building | `meridian_turret` | Ambush Gun | `turret` | mer_turret_w | turret tracking; aiming turret |
| Meridian Liberation Front | building | `meridian_aa_battery` | Stinger Nest | `aa_battery` | mer_aa_w | turret tracking; aiming turret |
| Meridian Liberation Front | building | `meridian_superweapon` | Blackout Pulse Array | `superweapon` | — | emitter rotation/charge; charging emitter |

## Shared archetypes across factions

| Category / model type | Factions using archetype |
|---|---|
| `infantry/rifle` | helios, iron_pact, meridian |
| `infantry/at_inf` | helios, iron_pact, meridian |
| `infantry/aa_inf` | helios, iron_pact, meridian |
| `infantry/recon` | helios, meridian |
| `infantry/engineer` | helios, iron_pact, meridian |
| `infantry/specops` | helios, iron_pact, meridian |
| `vehicle/supply_truck` | helios, iron_pact, meridian |
| `vehicle/mbt` | helios, iron_pact, meridian |
| `vehicle/missile_car` | helios, meridian, meridian |
| `vehicle/heavy_mbt` | helios, iron_pact |
| `vehicle/mobile_aa` | helios, iron_pact, iron_pact |
| `aircraft/drone` | helios, iron_pact, meridian |
| `aircraft/helicopter` | helios, meridian |
| `aircraft/fighter` | helios, iron_pact, meridian |
| `aircraft/bomber` | helios, iron_pact |
| `naval/naval_gunboat` | helios, iron_pact, meridian |
| `naval/naval_frigate` | helios, iron_pact, meridian |
| `infantry/heavy_inf` | iron_pact, meridian |
| `vehicle/scout` | iron_pact, meridian |
| `vehicle/artillery` | iron_pact, meridian |

## Geometry and review status

- Unit geometry is generated by category/model-type branches, with faction palettes and some faction-specific attachments. Same model types may share structural proportions across factions.
- Buildings are generated by building-type branches with faction palettes. Some faction building variants use data-name changes while sharing the same type geometry.
- No LOD, attachment metadata schema, model collision metadata registry, or automated animation validation registry was found.
- Next review step: capture front/rear/side/top/three-quarter, grayscale, black silhouette, and gameplay-camera views for each model type and faction, then record approved uniqueness exceptions.
