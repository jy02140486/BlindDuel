export const ASSET_MANIFEST = {
    stateGraphs: {
        hero: "./Data/StateGraphDef/LongSwordMan.json",
        rabble: "./Data/StateGraphDef/RabbleStick.json",
        manatarms: "./Data/StateGraphDef/ManatarmsSword.json"
    },
    testScripts: {
        rabbleBasicSequence: "./Data/TestScripts/rabble_stick_basic_sequence.json",
        rabbleThrowSequence: "./Data/TestScripts/rabble_stick_throw_sequence.json",
        manatarmsBasicSequence: "./Data/TestScripts/manatarms_basic_sequence.json"
    },
    atlas: {
        hero: {
            standing: "./Art/Sprite/longswordman/longswordman_standing.json",
            draw: "./Art/Sprite/longswordman/longswordman_draw.json",
            sheath: "./Art/Sprite/longswordman/longswordman_sheath.json",
            walk: "./Art/Sprite/longswordman/longswordman_walk.json",
            idle: "./Art/Sprite/longswordman/longswordman_idle.json",
            move: "./Art/Sprite/longswordman/longswordman_move.json",
            run: "./Art/Sprite/longswordman/longswordman_run.json",
            thrust: "./Art/Sprite/longswordman/longswordman_thrust.json",
            quart: "./Art/Sprite/longswordman/longswordman_quart.json",
            zornhut: "./Art/Sprite/longswordman/longswordman_zornhut.json",
            nachschlag: "./Art/Sprite/longswordman/longswordman_nachschlag.json",
            fullthrust: "./Art/Sprite/longswordman/longswordman_fullthrust.json",
            guard: "./Art/Sprite/longswordman/longswordman_Guard.json",
            dodge: "./Art/Sprite/longswordman/longswordman_dodge.json",
            clash: "./Art/Sprite/longswordman/longswordman_clash.json",
            hit: "./Art/Sprite/longswordman/longswordman_hit.json",
            defeated: "./Art/Sprite/longswordman/longswordman_defeated.json",
            pickup: "./Art/Sprite/longswordman/longswordman_pickup.json",
            eat: "./Art/Sprite/longswordman/longswordman_eat.json",
            drink: "./Art/Sprite/longswordman/longswordman_drink.json",
            topack: "./Art/Sprite/longswordman/longswordman_topack.json",
            sleep: "./Art/Sprite/longswordman/longswordman_sleep.json",
            throw: "./Art/Sprite/longswordman/longswordman_throw.json"
        },
        rabble: {
            idle: "./Art/Sprite/rabble_stick/rabble_stick_idle.json",
            move: "./Art/Sprite/rabble_stick/rabble_stick_move.json",
            swing: "./Art/Sprite/rabble_stick/rabble_stick_swing.json",
            thrust: "./Art/Sprite/rabble_stick/rabble_stick_thrust.json",
            hit: "./Art/Sprite/rabble_stick/rabble_stick_hit.json",
            dodge: "./Art/Sprite/rabble_stick/rabble_stick_Dodge.json",
            guard: "./Art/Sprite/rabble_stick/rabble_stick_guard.json",
            clash: "./Art/Sprite/rabble_stick/rabble_stick_clash.json",
            dash: "./Art/Sprite/rabble_stick/rabble_stick_dash.json",
            die: "./Art/Sprite/rabble_stick/rabble_stick_die.json",
            throw: "./Art/Sprite/rabble_stick/rabble_stick_throw.json",
            CS_turnaround: "./Art/Sprite/rabble_stick/rabble_stick_CS_turnaround.json",
            CS_awake: "./Art/Sprite/rabble_stick/rabble_stick_CS_awake.json"
        },
        manatarms: {
            idle: "./Art/Sprite/manatarms_sword/manatarms_sword_idle.json",
            move: "./Art/Sprite/manatarms_sword/manatarms_sword_move.json",
            quart: "./Art/Sprite/manatarms_sword/manatarms_sword_quart.json",
            reverse_quart: "./Art/Sprite/manatarms_sword/manatarms_sword_reverse_quart.json",
            smash: "./Art/Sprite/manatarms_sword/manatarms_sword_smash.json",
            hit: "./Art/Sprite/manatarms_sword/manatarms_sword_hit.json",
            knockdown: "./Art/Sprite/manatarms_sword/manatarms_sword_knockdown.json",
            clash: "./Art/Sprite/manatarms_sword/manatarms_sword_clash.json",
            stunned: "./Art/Sprite/manatarms_sword/manatarms_sword_stunned.json",
            CS_provoke: "./Art/Sprite/manatarms_sword/manatarms_sword_CS_provoke.json",
            CS_to_arms: "./Art/Sprite/manatarms_sword/manatarms_sword_CS_to_arms.json"
        },
        npc: {
            traveller: "./Art/Sprite/NPCs/traveller.json",
            merchant: "./Art/Sprite/NPCs/merchant.json",
            customer: "./Art/Sprite/NPCs/customer.json",
            customer2: "./Art/Sprite/NPCs/customer2.json",
            bard: "./Art/Sprite/NPCs/bard.json",
            tavernhost: "./Art/Sprite/NPCs/TavernHost.json"
        },
        companion: {
            charlotte: "./Art/Sprite/NPCs/Charlotte.json"
        },
        csChars: {
            prologue_rabble_flee0: "./Art/Sprite/CS_Chars/prologue_rabble_flee0.json",
            prologue_rabble_flee1: "./Art/Sprite/CS_Chars/prologue_rabble_flee1.json",
            prologue_rabble_flee2: "./Art/Sprite/CS_Chars/prologue_rabble_flee2.json",
            prologue_rabble_flee3: "./Art/Sprite/CS_Chars/prologue_rabble_flee3.json",
            ep1_charlotte_sleep: "./Art/Sprite/CS_Chars/ep1_charlotte_sleep.json",
            ep1_rabble_kidnap_charlotte: "./Art/Sprite/CS_Chars/ep1_rabble_kidnap_charlotte.json",
            ep1_wagon: "./Art/Sprite/CS_Chars/ep1_wagon.json"
        },
        environment: {
            altar: "./Art/Environment/altar.json"
        }
    },
    colliders: {
        hero: {
            standing: "./Data/CollisionMask/longswordman/longswordman_standing.collider.json",
            draw: "./Data/CollisionMask/longswordman/longswordman_draw.collider.json",
            sheath: "./Data/CollisionMask/longswordman/longswordman_sheath.collider.json",
            walk: "./Data/CollisionMask/longswordman/longswordman_walk.collider.json",
            idle: "./Data/CollisionMask/longswordman/longswordman_idle.collider.json",
            move: "./Data/CollisionMask/longswordman/longswordman_move.collider.json",
            thrust: "./Data/CollisionMask/longswordman/longswordman_thrust.collider.json",
            quart: "./Data/CollisionMask/longswordman/longswordman_quart.collider.json",
            zornhut: "./Data/CollisionMask/longswordman/longswordman_zornhut.collider.json",
            nachschlag: "./Data/CollisionMask/longswordman/longswordman_nachschlag.collider.json",
            fullthrust: "./Data/CollisionMask/longswordman/longswordman_fullthrust.collider.json",
            guard: "./Data/CollisionMask/longswordman/longswordman_Guard.collider.json",
            dodge: "./Data/CollisionMask/longswordman/longswordman_dodge.collider.json",
            clash: "./Data/CollisionMask/longswordman/longswordman_clash.collider.json",
            hit: "./Data/CollisionMask/longswordman/longswordman_hit.collider.json",
            defeated: "./Data/CollisionMask/longswordman/longswordman_defeated.collider.json",
            sleep: "./Data/CollisionMask/longswordman/longswordman_sleep.collider.json",
            throw: "./Data/CollisionMask/longswordman/longswordman_throw.collider.json"
        },
        rabble: {
            idle: "./Data/CollisionMask/rabble_stick/rabble_stick_idle.collider.json",
            move: "./Data/CollisionMask/rabble_stick/rabble_stick_move.collider.json",
            swing: "./Data/CollisionMask/rabble_stick/rabble_stick_swing.collider.json",
            thrust: "./Data/CollisionMask/rabble_stick/rabble_stick_thrust.collider.json",
            guard: "./Data/CollisionMask/rabble_stick/rabble_stick_guard.collider.json",
            clash: "./Data/CollisionMask/rabble_stick/rabble_stick_clash.collider.json",
            dash: "./Data/CollisionMask/rabble_stick/rabble_stick_dash.collider.json",
            dodge: "./Data/CollisionMask/rabble_stick/rabble_stick_Dodge.collider.json",
            die: "./Data/CollisionMask/rabble_stick/rabble_stick_die.collider.json",
            throw: "./Data/CollisionMask/rabble_stick/rabble_stick_throw.collider.json",
            CS_turnaround: "./Data/CollisionMask/rabble_stick/rabble_stick_CS_turnaround.collider.json",
            CS_awake: "./Data/CollisionMask/rabble_stick/rabble_stick_CS_awake.collider.json"
        },
        manatarms: {
            idle: "./Data/CollisionMask/manatarms_sword/manatarms_sword_idle.collider.json",
            move: "./Data/CollisionMask/manatarms_sword/manatarms_sword_move.collider.json",
            quart: "./Data/CollisionMask/manatarms_sword/manatarms_sword_quart.collider.json",
            reverse_quart: "./Data/CollisionMask/manatarms_sword/manatarms_sword_reverse_quart.collider.json",
            smash: "./Data/CollisionMask/manatarms_sword/manatarms_sword_smash.collider.json",
            hit: "./Data/CollisionMask/manatarms_sword/manatarms_sword_hit.collider.json",
            knockdown: "./Data/CollisionMask/manatarms_sword/manatarms_sword_knockdown.collider.json",
            clash: "./Data/CollisionMask/manatarms_sword/manatarms_sword_clash.collider.json",
            stunned: "./Data/CollisionMask/manatarms_sword/manatarms_sword_stunned.collider.json",
            CS_provoke: "./Data/CollisionMask/manatarms_sword/manatarms_sword_CS_provoke.collider.json",
            CS_to_arms: "./Data/CollisionMask/manatarms_sword/manatarms_sword_CS_to_arms.collider.json"
        }
    },
    animationEvents: {
        hero: {
            walk: "./Data/AnimationEvents/longswordman/longswordman_walk.events.json",
            move: "./Data/AnimationEvents/longswordman/longswordman_move.events.json",
            thrust: "./Data/AnimationEvents/longswordman/longswordman_thrust.events.json",
            quart: "./Data/AnimationEvents/longswordman/longswordman_quart.events.json",
            zornhut: "./Data/AnimationEvents/longswordman/longswordman_zornhut.events.json",
            nachschlag: "./Data/AnimationEvents/longswordman/longswordman_nachschlag.events.json",
            fullthrust: "./Data/AnimationEvents/longswordman/longswordman_fullthrust.events.json",
            sheath: "./Data/AnimationEvents/longswordman/longswordman_sheath.events.json",
            draw: "./Data/AnimationEvents/longswordman/longswordman_draw.events.json",
            throw: "./Data/AnimationEvents/longswordman/longswordman_throw.events.json",
            run: "./Data/AnimationEvents/longswordman/longswordman_run.events.json",
            eat: "./Data/AnimationEvents/longswordman/longswordman_eat.events.json",
            drink: "./Data/AnimationEvents/longswordman/longswordman_drink.events.json",
            topack: "./Data/AnimationEvents/longswordman/longswordman_topack.events.json"
        },
        rabble: {
            die: "./Data/AnimationEvents/rabble_stick/rabble_stick_die.events.json",
            move: "./Data/AnimationEvents/rabble_stick/rabble_stick_move.events.json",
            swing: "./Data/AnimationEvents/rabble_stick/rabble_stick_swing.events.json",
            thrust: "./Data/AnimationEvents/rabble_stick/rabble_stick_thrust.events.json",
            throw: "./Data/AnimationEvents/rabble_stick/rabble_stick_throw.events.json"
        },
        manatarms: {
            move: "./Data/AnimationEvents/manatarms_sword/manatarms_sword_move.events.json",
            knockdown: "./Data/AnimationEvents/manatarms_sword/manatarms_sword_knockdown.events.json",
            quart: "./Data/AnimationEvents/manatarms_sword/manatarms_sword_quart.events.json",
            reverse_quart: "./Data/AnimationEvents/manatarms_sword/manatarms_sword_reverse_quart.events.json",
            smash: "./Data/AnimationEvents/manatarms_sword/manatarms_sword_smash.events.json"
        }
    },
    rootMotion: {
        hero: {
            eat: "./Data/RootMotion/longswordman/longswordman_eat.occupancy.json",
            pickup: "./Data/RootMotion/longswordman/longswordman_pickup.occupancy.json",
            drink: "./Data/RootMotion/longswordman/longswordman_drink.occupancy.json",
            topack: "./Data/RootMotion/longswordman/longswordman_topack.occupancy.json",
            run: "./Data/RootMotion/longswordman/longswordman_run.occupancy.json"
        },
        npc: {
            traveller: "./Data/RootMotion/NPCs/traveller.json",
            merchant: "./Data/RootMotion/NPCs/merchant.json",
            customer: "./Data/RootMotion/NPCs/customer.json",
            customer2: "./Data/RootMotion/NPCs/customer2.json",
            bard: "./Data/RootMotion/NPCs/bard.json",
            tavernhost: "./Data/RootMotion/NPCs/TavernHost.json"
        },
        companion: {
            charlotte: "./Data/RootMotion/NPCs/Charlotte.json"
        },
        csChars: {
            prologue_rabble_flee0: "./Data/RootMotion/CS_Chars/prologue_rabble_flee0.json",
            prologue_rabble_flee1: "./Data/RootMotion/CS_Chars/prologue_rabble_flee1.json",
            prologue_rabble_flee2: "./Data/RootMotion/CS_Chars/prologue_rabble_flee2.json",
            prologue_rabble_flee3: "./Data/RootMotion/CS_Chars/prologue_rabble_flee3.json",
            ep1_charlotte_sleep: "./Data/RootMotion/CS_Chars/ep1_charlotte_sleep.json",
            ep1_rabble_kidnap_charlotte: "./Data/RootMotion/CS_Chars/ep1_rabble_kidnap_charlotte.json",
            ep1_wagon: "./Data/RootMotion/CS_Chars/ep1_wagon.json"
        }
    },
    occupancy: {
        npc: {
            traveller: "./Data/RootMotion/NPCs/traveller.occupancy.json",
            merchant: "./Data/RootMotion/NPCs/merchant.occupancy.json",
            customer: "./Data/RootMotion/NPCs/customer.occupancy.json",
            customer2: "./Data/RootMotion/NPCs/customer2.occupancy.json",
            bard: "./Data/RootMotion/NPCs/bard.occupancy.json",
            tavernhost: "./Data/RootMotion/NPCs/TavernHost.occupancy.json"
        },
        companion: {
            charlotte: "./Data/RootMotion/NPCs/Charlotte.occupancy.json"
        }
    },
    stageMasks: {
        tavern_indoor: "./Data/StageMask/Tavern_indoorstage.mask.json",
        tavern_room: "./Data/StageMask/tavern_room.mask.json"
    },
    ui: {
        arrow: "./Art/Sprite/UI/arrow.json"
    },
    items: {
        ham: "./Art/Sprite/items/Ham.json",
        tea: "./Art/Sprite/items/Tea.json",
        dagger: "./Art/Sprite/items/dagger.json",
        daggerpack: "./Art/Sprite/items/daggerpack.json",
        altar_gem: "./Art/Sprite/items/altar_gem.json",
        music_sheet: "./Art/Sprite/items/MusicSheet.json"
    },
    audio: {
        clips: "./Data/Audio/audio_clips.json",
        buses: "./Data/Audio/audio_buses.json",
        music: "./Data/Audio/music_clips.json",
        sfxMap: "./Data/Audio/sfx_map.json"
    }
};
