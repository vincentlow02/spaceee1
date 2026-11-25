import {createMaterialSlots} from '@/features/materials/materialViewModel';
import MaterialPhoto from './MaterialPhoto';
import styles from './SelectedMaterialSamples.module.css';

export default function SelectedMaterialSamples({entries,showNames=false}) {
  return (
    <div className={styles.samples} data-show-names={showNames} aria-label="選択した素材">
      {createMaterialSlots(entries).map(({position,material})=>(
        <div key={position} className={styles.sample}>
          <div className={styles.well}>
            <span>{position}</span>
            {material && <div className={styles.frame} data-jute={material.id==='jute'}>
              <MaterialPhoto key={material.id} material={material} className={styles.photo}/>
            </div>}
          </div>
          {showNames && material && <span className={styles.name}>{material.japaneseName || material.name}</span>}
        </div>
      ))}
    </div>
  );
}
