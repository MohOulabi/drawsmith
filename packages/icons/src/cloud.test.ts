import { describe, expect, it } from 'vitest';
import { cloudIconName, cloudIconSet } from './cloud';

const S3 =
  '<?xml version="1.0" encoding="UTF-8"?><svg width="64px" height="64px" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><title>Icon-Architecture/64/Arch_Amazon-Simple-Storage-Service_64</title><g fill="none" fill-rule="evenodd"><rect fill="#7AA116" x="0" y="0" width="64" height="64"/><path d="M20 20h24v24H20z" fill="#FFFFFF"/></g></svg>';

describe('cloudIconName', () => {
  it.each([
    [
      'Arch_Amazon-Simple-Storage-Service_64.svg',
      'amazon-simple-storage-service',
    ],
    [
      'Architecture-Service-Icons/Arch_Storage/64/Arch_Amazon-EC2_64.svg',
      'amazon-ec2',
    ],
    ['Res_Amazon-EC2_Instance_48.svg', 'amazon-ec2-instance'],
    [
      'Azure_Public_Service_Icons/Icons/compute/10021-icon-service-Virtual-Machine.svg',
      'virtual-machine',
    ],
    ['BigQuery-512-color.svg', 'bigquery'],
    ['cloud_run.svg', 'cloud-run'],
  ])('%s is %s', (path, name) => {
    expect(cloudIconName(path)).toBe(name);
  });
});

describe('cloudIconSet', () => {
  it('reads the files given, keeping the provider colours', () => {
    const aws = cloudIconSet(
      [
        {
          path: 'x/Arch_Amazon-Simple-Storage-Service_16.svg',
          svg: '<svg viewBox="0 0 16 16"><path d="M0 0h1v1z"/></svg>',
        },
        { path: 'x/Arch_Amazon-Simple-Storage-Service_64.svg', svg: S3 },
        { path: 'x/readme.txt', svg: 'not an icon' },
      ],
      { prefix: 'aws' }
    );
    expect(aws.names()).toEqual(['aws:amazon-simple-storage-service']);
    const g = aws.get('aws:amazon-simple-storage-service');
    expect(g?.viewBox).toEqual([0, 0, 64, 64]);
    expect(g?.paths.map(p => p.color)).toEqual(['#7aa116', '#ffffff']);
    expect(g?.paths[0]?.fillRule).toBe('evenodd');
  });

  it('draws in the node colour only when asked', () => {
    const aws = cloudIconSet([{ path: 'a_64.svg', svg: S3 }], {
      prefix: 'aws',
      glyphColors: 'mono',
    });
    expect(aws.get('aws:a')?.paths.every(p => p.color === undefined)).toBe(
      true
    );
  });

  it('refuses a file with a script and says which', () => {
    const set = cloudIconSet(
      [
        {
          path: 'bad.svg',
          svg: '<svg viewBox="0 0 1 1"><script>x()</script></svg>',
        },
      ],
      { prefix: 'gcp' }
    );
    expect(set.has('gcp:bad')).toBe(false);
    expect(set.explain('gcp:bad')).toMatch(
      /^bad\.svg: refused: it holds a script/
    );
    expect(set.explain('gcp:none')).toMatch(/no icon/);
  });

  it('takes a label for a picker', () => {
    const aws = cloudIconSet([{ path: 'a_64.svg', svg: S3 }], {
      prefix: 'aws',
      label: 'AWS',
    });
    expect(aws.label).toBe('AWS');
    expect(aws.explain('aws:a')).toBeUndefined();
    expect(aws.explain('other:a')).toMatch(/not in the set "aws"/);
  });

  it('needs a plain prefix', () => {
    expect(() => cloudIconSet([], { prefix: 'AWS icons' })).toThrow(/prefix/);
  });
});
