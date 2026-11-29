import { describe, expect, it } from 'vitest';

import { here } from '../schema/test-files';
import {
  cosSin,
  normalAngle,
  resizedAbout,
  rotatedBounds,
  rotatedCorners,
  sameBox,
  toOwn,
  toPage,
} from './angle';
import { cosSinHash } from './test-angle';

/* The bits of cos and sin at every whole degree, as `cosSin` gives them:
   two IEEE doubles written as hex, cosine first. Every engine must give
   exactly these. */
const BITS: string[] = [
  '3ff0000000000000 0000000000000000',
  '3feffec097f5af8a 3f91df0b2b89dd1d',
  '3feffb0278bf0567 3fa1de58c9f7dc27',
  '3feff4c5ed12e61d 3faacbc748efc90d',
  '3fefec0b7170fff6 3fb1db8f6d6a5127',
  '3fefe0d3b41815a2 3fb64fd6b8c28102',
  '3fefd31f94f867c6 3fbac2609b3c576c',
  '3fefc2f025a23e8b 3fbf32d44c4f62d2',
  '3fefb046a930947a 3fc1d06c968d9e18',
  '3fef9b24942fe45c 3fc4060b67a85375',
  '3fef838b8c811c17 3fc63a1a7e0b738a',
  '3fef697d6938b6c2 3fc86c6ddd76624f',
  '3fef4cfc327a0080 3fca9cd9ac4258f5',
  '3fef2e0a214e870f 3fcccb3236cdc674',
  '3fef0ca99f79ba25 3fcef74bf2e4b91c',
  '3feee8dd4748bf15 3fd0907dc1930690',
  '3feec2a7e35e7b80 3fd1a40add328e28',
  '3fee9a0c6e7bdb20 3fd2b637cf83d5c7',
  '3fee6f0e134454ff 3fd3c6ef372fe94f',
  '3fee41b02bfeb4cb 3fd4d61bd000cdda',
  '3fee11f642522d1c 3fd5e3a8748a0bf5',
  '3feddfe40effb805 3fd6ef801fced33b',
  '3fedab7d7997cb58 3fd7f98deee59681',
  '3fed74c6982c666f 3fd901bd2298ffaa',
  '3fed3bc3aeff7f95 3fda07f921061ad0',
  '3fed0079302dd768 3fdb0c2d77379852',
  '3fecc2ebbb5638ca 3fdc0e45dabe05c8',
  '3fec83201d3d2c6d 3fdd0e2e2b44de00',
  '3fec411b4f6d2708 3fde0bd274245078',
  '3febfce277d339c7 3fdf071eedefa0eb',
  '3febb67ae8584cab 3fdfffffffffffff',
  '3feb6dea1e76eade 3fe07b3120fddf13',
  '3feb2335c2cda946 3fe0f5193eacdd29',
  '3fead663a8ae2fdc 3fe16daed770771c',
  '3fea8779cda8eea5 3fe1e4e88411fd12',
  '3fea367e59158747 3fe25abcf87c4978',
  '3fe9e3779b97f4a8 3fe2cf2304755a5e',
  '3fe98e6c0ea27a15 3fe342119455beb5',
  '3fe9376253f463d2 3fe3b37fb1bdc939',
  '3fe8de613515a328 3fe4236484487abd',
  '3fe8836fa2cf503a 3fe491b7523c161c',
  '3fe82694b4a11c37 3fe4fe6f81384fd3',
  '3fe7c7d7a833bec2 3fe5698496e20bd7',
  '3fe7673fe0c86983 3fe5d2ee398c9c2b',
  '3fe704d4e6a54d39 3fe63aa430e07310',
  '3fe6a09e667f3bcd 3fe6a09e667f3bcd',
  '3fe63aa430e07310 3fe704d4e6a54d39',
  '3fe5d2ee398c9c2b 3fe7673fe0c86983',
  '3fe5698496e20bd7 3fe7c7d7a833bec2',
  '3fe4fe6f81384fd3 3fe82694b4a11c37',
  '3fe491b7523c161c 3fe8836fa2cf503a',
  '3fe4236484487abd 3fe8de613515a328',
  '3fe3b37fb1bdc939 3fe9376253f463d2',
  '3fe342119455beb5 3fe98e6c0ea27a15',
  '3fe2cf2304755a5e 3fe9e3779b97f4a8',
  '3fe25abcf87c4978 3fea367e59158747',
  '3fe1e4e88411fd12 3fea8779cda8eea5',
  '3fe16daed770771c 3fead663a8ae2fdc',
  '3fe0f5193eacdd29 3feb2335c2cda946',
  '3fe07b3120fddf13 3feb6dea1e76eade',
  '3fdfffffffffffff 3febb67ae8584cab',
  '3fdf071eedefa0eb 3febfce277d339c7',
  '3fde0bd274245078 3fec411b4f6d2708',
  '3fdd0e2e2b44de00 3fec83201d3d2c6d',
  '3fdc0e45dabe05c8 3fecc2ebbb5638ca',
  '3fdb0c2d77379852 3fed0079302dd768',
  '3fda07f921061ad0 3fed3bc3aeff7f95',
  '3fd901bd2298ffaa 3fed74c6982c666f',
  '3fd7f98deee59681 3fedab7d7997cb58',
  '3fd6ef801fced33b 3feddfe40effb805',
  '3fd5e3a8748a0bf5 3fee11f642522d1c',
  '3fd4d61bd000cdda 3fee41b02bfeb4cb',
  '3fd3c6ef372fe94f 3fee6f0e134454ff',
  '3fd2b637cf83d5c7 3fee9a0c6e7bdb20',
  '3fd1a40add328e28 3feec2a7e35e7b80',
  '3fd0907dc1930690 3feee8dd4748bf15',
  '3fcef74bf2e4b91c 3fef0ca99f79ba25',
  '3fcccb3236cdc674 3fef2e0a214e870f',
  '3fca9cd9ac4258f5 3fef4cfc327a0080',
  '3fc86c6ddd76624f 3fef697d6938b6c2',
  '3fc63a1a7e0b738a 3fef838b8c811c17',
  '3fc4060b67a85375 3fef9b24942fe45c',
  '3fc1d06c968d9e18 3fefb046a930947a',
  '3fbf32d44c4f62d2 3fefc2f025a23e8b',
  '3fbac2609b3c576c 3fefd31f94f867c6',
  '3fb64fd6b8c28102 3fefe0d3b41815a2',
  '3fb1db8f6d6a5127 3fefec0b7170fff6',
  '3faacbc748efc90d 3feff4c5ed12e61d',
  '3fa1de58c9f7dc27 3feffb0278bf0567',
  '3f91df0b2b89dd1d 3feffec097f5af8a',
  '0000000000000000 3ff0000000000000',
  'bf91df0b2b89dd1d 3feffec097f5af8a',
  'bfa1de58c9f7dc27 3feffb0278bf0567',
  'bfaacbc748efc90d 3feff4c5ed12e61d',
  'bfb1db8f6d6a5127 3fefec0b7170fff6',
  'bfb64fd6b8c28102 3fefe0d3b41815a2',
  'bfbac2609b3c576c 3fefd31f94f867c6',
  'bfbf32d44c4f62d2 3fefc2f025a23e8b',
  'bfc1d06c968d9e18 3fefb046a930947a',
  'bfc4060b67a85375 3fef9b24942fe45c',
  'bfc63a1a7e0b738a 3fef838b8c811c17',
  'bfc86c6ddd76624f 3fef697d6938b6c2',
  'bfca9cd9ac4258f5 3fef4cfc327a0080',
  'bfcccb3236cdc674 3fef2e0a214e870f',
  'bfcef74bf2e4b91c 3fef0ca99f79ba25',
  'bfd0907dc1930690 3feee8dd4748bf15',
  'bfd1a40add328e28 3feec2a7e35e7b80',
  'bfd2b637cf83d5c7 3fee9a0c6e7bdb20',
  'bfd3c6ef372fe94f 3fee6f0e134454ff',
  'bfd4d61bd000cdda 3fee41b02bfeb4cb',
  'bfd5e3a8748a0bf5 3fee11f642522d1c',
  'bfd6ef801fced33b 3feddfe40effb805',
  'bfd7f98deee59681 3fedab7d7997cb58',
  'bfd901bd2298ffaa 3fed74c6982c666f',
  'bfda07f921061ad0 3fed3bc3aeff7f95',
  'bfdb0c2d77379852 3fed0079302dd768',
  'bfdc0e45dabe05c8 3fecc2ebbb5638ca',
  'bfdd0e2e2b44de00 3fec83201d3d2c6d',
  'bfde0bd274245078 3fec411b4f6d2708',
  'bfdf071eedefa0eb 3febfce277d339c7',
  'bfdfffffffffffff 3febb67ae8584cab',
  'bfe07b3120fddf13 3feb6dea1e76eade',
  'bfe0f5193eacdd29 3feb2335c2cda946',
  'bfe16daed770771c 3fead663a8ae2fdc',
  'bfe1e4e88411fd12 3fea8779cda8eea5',
  'bfe25abcf87c4978 3fea367e59158747',
  'bfe2cf2304755a5e 3fe9e3779b97f4a8',
  'bfe342119455beb5 3fe98e6c0ea27a15',
  'bfe3b37fb1bdc939 3fe9376253f463d2',
  'bfe4236484487abd 3fe8de613515a328',
  'bfe491b7523c161c 3fe8836fa2cf503a',
  'bfe4fe6f81384fd3 3fe82694b4a11c37',
  'bfe5698496e20bd7 3fe7c7d7a833bec2',
  'bfe5d2ee398c9c2b 3fe7673fe0c86983',
  'bfe63aa430e07310 3fe704d4e6a54d39',
  'bfe6a09e667f3bcd 3fe6a09e667f3bcd',
  'bfe704d4e6a54d39 3fe63aa430e07310',
  'bfe7673fe0c86983 3fe5d2ee398c9c2b',
  'bfe7c7d7a833bec2 3fe5698496e20bd7',
  'bfe82694b4a11c37 3fe4fe6f81384fd3',
  'bfe8836fa2cf503a 3fe491b7523c161c',
  'bfe8de613515a328 3fe4236484487abd',
  'bfe9376253f463d2 3fe3b37fb1bdc939',
  'bfe98e6c0ea27a15 3fe342119455beb5',
  'bfe9e3779b97f4a8 3fe2cf2304755a5e',
  'bfea367e59158747 3fe25abcf87c4978',
  'bfea8779cda8eea5 3fe1e4e88411fd12',
  'bfead663a8ae2fdc 3fe16daed770771c',
  'bfeb2335c2cda946 3fe0f5193eacdd29',
  'bfeb6dea1e76eade 3fe07b3120fddf13',
  'bfebb67ae8584cab 3fdfffffffffffff',
  'bfebfce277d339c7 3fdf071eedefa0eb',
  'bfec411b4f6d2708 3fde0bd274245078',
  'bfec83201d3d2c6d 3fdd0e2e2b44de00',
  'bfecc2ebbb5638ca 3fdc0e45dabe05c8',
  'bfed0079302dd768 3fdb0c2d77379852',
  'bfed3bc3aeff7f95 3fda07f921061ad0',
  'bfed74c6982c666f 3fd901bd2298ffaa',
  'bfedab7d7997cb58 3fd7f98deee59681',
  'bfeddfe40effb805 3fd6ef801fced33b',
  'bfee11f642522d1c 3fd5e3a8748a0bf5',
  'bfee41b02bfeb4cb 3fd4d61bd000cdda',
  'bfee6f0e134454ff 3fd3c6ef372fe94f',
  'bfee9a0c6e7bdb20 3fd2b637cf83d5c7',
  'bfeec2a7e35e7b80 3fd1a40add328e28',
  'bfeee8dd4748bf15 3fd0907dc1930690',
  'bfef0ca99f79ba25 3fcef74bf2e4b91c',
  'bfef2e0a214e870f 3fcccb3236cdc674',
  'bfef4cfc327a0080 3fca9cd9ac4258f5',
  'bfef697d6938b6c2 3fc86c6ddd76624f',
  'bfef838b8c811c17 3fc63a1a7e0b738a',
  'bfef9b24942fe45c 3fc4060b67a85375',
  'bfefb046a930947a 3fc1d06c968d9e18',
  'bfefc2f025a23e8b 3fbf32d44c4f62d2',
  'bfefd31f94f867c6 3fbac2609b3c576c',
  'bfefe0d3b41815a2 3fb64fd6b8c28102',
  'bfefec0b7170fff6 3fb1db8f6d6a5127',
  'bfeff4c5ed12e61d 3faacbc748efc90d',
  'bfeffb0278bf0567 3fa1de58c9f7dc27',
  'bfeffec097f5af8a 3f91df0b2b89dd1d',
  'bff0000000000000 0000000000000000',
  'bfeffec097f5af8a bf91df0b2b89dd1d',
  'bfeffb0278bf0567 bfa1de58c9f7dc27',
  'bfeff4c5ed12e61d bfaacbc748efc90d',
  'bfefec0b7170fff6 bfb1db8f6d6a5127',
  'bfefe0d3b41815a2 bfb64fd6b8c28102',
  'bfefd31f94f867c6 bfbac2609b3c576c',
  'bfefc2f025a23e8b bfbf32d44c4f62d2',
  'bfefb046a930947a bfc1d06c968d9e18',
  'bfef9b24942fe45c bfc4060b67a85375',
  'bfef838b8c811c17 bfc63a1a7e0b738a',
  'bfef697d6938b6c2 bfc86c6ddd76624f',
  'bfef4cfc327a0080 bfca9cd9ac4258f5',
  'bfef2e0a214e870f bfcccb3236cdc674',
  'bfef0ca99f79ba25 bfcef74bf2e4b91c',
  'bfeee8dd4748bf15 bfd0907dc1930690',
  'bfeec2a7e35e7b80 bfd1a40add328e28',
  'bfee9a0c6e7bdb20 bfd2b637cf83d5c7',
  'bfee6f0e134454ff bfd3c6ef372fe94f',
  'bfee41b02bfeb4cb bfd4d61bd000cdda',
  'bfee11f642522d1c bfd5e3a8748a0bf5',
  'bfeddfe40effb805 bfd6ef801fced33b',
  'bfedab7d7997cb58 bfd7f98deee59681',
  'bfed74c6982c666f bfd901bd2298ffaa',
  'bfed3bc3aeff7f95 bfda07f921061ad0',
  'bfed0079302dd768 bfdb0c2d77379852',
  'bfecc2ebbb5638ca bfdc0e45dabe05c8',
  'bfec83201d3d2c6d bfdd0e2e2b44de00',
  'bfec411b4f6d2708 bfde0bd274245078',
  'bfebfce277d339c7 bfdf071eedefa0eb',
  'bfebb67ae8584cab bfdfffffffffffff',
  'bfeb6dea1e76eade bfe07b3120fddf13',
  'bfeb2335c2cda946 bfe0f5193eacdd29',
  'bfead663a8ae2fdc bfe16daed770771c',
  'bfea8779cda8eea5 bfe1e4e88411fd12',
  'bfea367e59158747 bfe25abcf87c4978',
  'bfe9e3779b97f4a8 bfe2cf2304755a5e',
  'bfe98e6c0ea27a15 bfe342119455beb5',
  'bfe9376253f463d2 bfe3b37fb1bdc939',
  'bfe8de613515a328 bfe4236484487abd',
  'bfe8836fa2cf503a bfe491b7523c161c',
  'bfe82694b4a11c37 bfe4fe6f81384fd3',
  'bfe7c7d7a833bec2 bfe5698496e20bd7',
  'bfe7673fe0c86983 bfe5d2ee398c9c2b',
  'bfe704d4e6a54d39 bfe63aa430e07310',
  'bfe6a09e667f3bcd bfe6a09e667f3bcd',
  'bfe63aa430e07310 bfe704d4e6a54d39',
  'bfe5d2ee398c9c2b bfe7673fe0c86983',
  'bfe5698496e20bd7 bfe7c7d7a833bec2',
  'bfe4fe6f81384fd3 bfe82694b4a11c37',
  'bfe491b7523c161c bfe8836fa2cf503a',
  'bfe4236484487abd bfe8de613515a328',
  'bfe3b37fb1bdc939 bfe9376253f463d2',
  'bfe342119455beb5 bfe98e6c0ea27a15',
  'bfe2cf2304755a5e bfe9e3779b97f4a8',
  'bfe25abcf87c4978 bfea367e59158747',
  'bfe1e4e88411fd12 bfea8779cda8eea5',
  'bfe16daed770771c bfead663a8ae2fdc',
  'bfe0f5193eacdd29 bfeb2335c2cda946',
  'bfe07b3120fddf13 bfeb6dea1e76eade',
  'bfdfffffffffffff bfebb67ae8584cab',
  'bfdf071eedefa0eb bfebfce277d339c7',
  'bfde0bd274245078 bfec411b4f6d2708',
  'bfdd0e2e2b44de00 bfec83201d3d2c6d',
  'bfdc0e45dabe05c8 bfecc2ebbb5638ca',
  'bfdb0c2d77379852 bfed0079302dd768',
  'bfda07f921061ad0 bfed3bc3aeff7f95',
  'bfd901bd2298ffaa bfed74c6982c666f',
  'bfd7f98deee59681 bfedab7d7997cb58',
  'bfd6ef801fced33b bfeddfe40effb805',
  'bfd5e3a8748a0bf5 bfee11f642522d1c',
  'bfd4d61bd000cdda bfee41b02bfeb4cb',
  'bfd3c6ef372fe94f bfee6f0e134454ff',
  'bfd2b637cf83d5c7 bfee9a0c6e7bdb20',
  'bfd1a40add328e28 bfeec2a7e35e7b80',
  'bfd0907dc1930690 bfeee8dd4748bf15',
  'bfcef74bf2e4b91c bfef0ca99f79ba25',
  'bfcccb3236cdc674 bfef2e0a214e870f',
  'bfca9cd9ac4258f5 bfef4cfc327a0080',
  'bfc86c6ddd76624f bfef697d6938b6c2',
  'bfc63a1a7e0b738a bfef838b8c811c17',
  'bfc4060b67a85375 bfef9b24942fe45c',
  'bfc1d06c968d9e18 bfefb046a930947a',
  'bfbf32d44c4f62d2 bfefc2f025a23e8b',
  'bfbac2609b3c576c bfefd31f94f867c6',
  'bfb64fd6b8c28102 bfefe0d3b41815a2',
  'bfb1db8f6d6a5127 bfefec0b7170fff6',
  'bfaacbc748efc90d bfeff4c5ed12e61d',
  'bfa1de58c9f7dc27 bfeffb0278bf0567',
  'bf91df0b2b89dd1d bfeffec097f5af8a',
  '0000000000000000 bff0000000000000',
  '3f91df0b2b89dd1d bfeffec097f5af8a',
  '3fa1de58c9f7dc27 bfeffb0278bf0567',
  '3faacbc748efc90d bfeff4c5ed12e61d',
  '3fb1db8f6d6a5127 bfefec0b7170fff6',
  '3fb64fd6b8c28102 bfefe0d3b41815a2',
  '3fbac2609b3c576c bfefd31f94f867c6',
  '3fbf32d44c4f62d2 bfefc2f025a23e8b',
  '3fc1d06c968d9e18 bfefb046a930947a',
  '3fc4060b67a85375 bfef9b24942fe45c',
  '3fc63a1a7e0b738a bfef838b8c811c17',
  '3fc86c6ddd76624f bfef697d6938b6c2',
  '3fca9cd9ac4258f5 bfef4cfc327a0080',
  '3fcccb3236cdc674 bfef2e0a214e870f',
  '3fcef74bf2e4b91c bfef0ca99f79ba25',
  '3fd0907dc1930690 bfeee8dd4748bf15',
  '3fd1a40add328e28 bfeec2a7e35e7b80',
  '3fd2b637cf83d5c7 bfee9a0c6e7bdb20',
  '3fd3c6ef372fe94f bfee6f0e134454ff',
  '3fd4d61bd000cdda bfee41b02bfeb4cb',
  '3fd5e3a8748a0bf5 bfee11f642522d1c',
  '3fd6ef801fced33b bfeddfe40effb805',
  '3fd7f98deee59681 bfedab7d7997cb58',
  '3fd901bd2298ffaa bfed74c6982c666f',
  '3fda07f921061ad0 bfed3bc3aeff7f95',
  '3fdb0c2d77379852 bfed0079302dd768',
  '3fdc0e45dabe05c8 bfecc2ebbb5638ca',
  '3fdd0e2e2b44de00 bfec83201d3d2c6d',
  '3fde0bd274245078 bfec411b4f6d2708',
  '3fdf071eedefa0eb bfebfce277d339c7',
  '3fdfffffffffffff bfebb67ae8584cab',
  '3fe07b3120fddf13 bfeb6dea1e76eade',
  '3fe0f5193eacdd29 bfeb2335c2cda946',
  '3fe16daed770771c bfead663a8ae2fdc',
  '3fe1e4e88411fd12 bfea8779cda8eea5',
  '3fe25abcf87c4978 bfea367e59158747',
  '3fe2cf2304755a5e bfe9e3779b97f4a8',
  '3fe342119455beb5 bfe98e6c0ea27a15',
  '3fe3b37fb1bdc939 bfe9376253f463d2',
  '3fe4236484487abd bfe8de613515a328',
  '3fe491b7523c161c bfe8836fa2cf503a',
  '3fe4fe6f81384fd3 bfe82694b4a11c37',
  '3fe5698496e20bd7 bfe7c7d7a833bec2',
  '3fe5d2ee398c9c2b bfe7673fe0c86983',
  '3fe63aa430e07310 bfe704d4e6a54d39',
  '3fe6a09e667f3bcd bfe6a09e667f3bcd',
  '3fe704d4e6a54d39 bfe63aa430e07310',
  '3fe7673fe0c86983 bfe5d2ee398c9c2b',
  '3fe7c7d7a833bec2 bfe5698496e20bd7',
  '3fe82694b4a11c37 bfe4fe6f81384fd3',
  '3fe8836fa2cf503a bfe491b7523c161c',
  '3fe8de613515a328 bfe4236484487abd',
  '3fe9376253f463d2 bfe3b37fb1bdc939',
  '3fe98e6c0ea27a15 bfe342119455beb5',
  '3fe9e3779b97f4a8 bfe2cf2304755a5e',
  '3fea367e59158747 bfe25abcf87c4978',
  '3fea8779cda8eea5 bfe1e4e88411fd12',
  '3fead663a8ae2fdc bfe16daed770771c',
  '3feb2335c2cda946 bfe0f5193eacdd29',
  '3feb6dea1e76eade bfe07b3120fddf13',
  '3febb67ae8584cab bfdfffffffffffff',
  '3febfce277d339c7 bfdf071eedefa0eb',
  '3fec411b4f6d2708 bfde0bd274245078',
  '3fec83201d3d2c6d bfdd0e2e2b44de00',
  '3fecc2ebbb5638ca bfdc0e45dabe05c8',
  '3fed0079302dd768 bfdb0c2d77379852',
  '3fed3bc3aeff7f95 bfda07f921061ad0',
  '3fed74c6982c666f bfd901bd2298ffaa',
  '3fedab7d7997cb58 bfd7f98deee59681',
  '3feddfe40effb805 bfd6ef801fced33b',
  '3fee11f642522d1c bfd5e3a8748a0bf5',
  '3fee41b02bfeb4cb bfd4d61bd000cdda',
  '3fee6f0e134454ff bfd3c6ef372fe94f',
  '3fee9a0c6e7bdb20 bfd2b637cf83d5c7',
  '3feec2a7e35e7b80 bfd1a40add328e28',
  '3feee8dd4748bf15 bfd0907dc1930690',
  '3fef0ca99f79ba25 bfcef74bf2e4b91c',
  '3fef2e0a214e870f bfcccb3236cdc674',
  '3fef4cfc327a0080 bfca9cd9ac4258f5',
  '3fef697d6938b6c2 bfc86c6ddd76624f',
  '3fef838b8c811c17 bfc63a1a7e0b738a',
  '3fef9b24942fe45c bfc4060b67a85375',
  '3fefb046a930947a bfc1d06c968d9e18',
  '3fefc2f025a23e8b bfbf32d44c4f62d2',
  '3fefd31f94f867c6 bfbac2609b3c576c',
  '3fefe0d3b41815a2 bfb64fd6b8c28102',
  '3fefec0b7170fff6 bfb1db8f6d6a5127',
  '3feff4c5ed12e61d bfaacbc748efc90d',
  '3feffb0278bf0567 bfa1de58c9f7dc27',
  '3feffec097f5af8a bf91df0b2b89dd1d',
];

interface ChildProcess {
  spawnSync(
    command: string,
    args: string[],
    options: { encoding: 'utf8' }
  ): { status: number | null; stdout: string; stderr: string; error?: Error };
}

const CHILD: string = 'node:child_process';
const child = (await import(CHILD)) as ChildProcess;

function bits(v: number): string {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, v);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

describe('normalAngle', () => {
  it('brings any angle into 0 up to but not 360, to 0.01', () => {
    expect(normalAngle(0)).toBe(0);
    expect(normalAngle(-90)).toBe(270);
    expect(normalAngle(450)).toBe(90);
    expect(normalAngle(360)).toBe(0);
    expect(normalAngle(-360)).toBe(0);
    expect(Object.is(normalAngle(-0), 0)).toBe(true);
    expect(normalAngle(359.996)).toBe(0);
    expect(normalAngle(12.345)).toBe(12.35);
    expect(normalAngle(Number.NaN)).toBe(0);
    expect(normalAngle(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('cosSin', () => {
  it('gives the stored bits at every whole degree', () => {
    expect(BITS).toHaveLength(360);
    for (let d = 0; d < 360; d++) {
      const [c, s] = cosSin(d);
      expect(`${bits(c)} ${bits(s)}`, `${d} degrees`).toBe(BITS[d]);
    }
  });

  it('gives exact values at quarter turns and never minus zero', () => {
    expect(cosSin(0)).toEqual([1, 0]);
    expect(cosSin(90)).toEqual([0, 1]);
    expect(cosSin(180)).toEqual([-1, 0]);
    expect(cosSin(270)).toEqual([0, -1]);
    for (const d of [0, 90, 180, 270])
      for (const v of cosSin(d)) expect(Object.is(v, -0)).toBe(false);
    expect(cosSin(45)).toEqual([Math.SQRT1_2, Math.SQRT1_2]);
    expect(cosSin(-90)).toBe(cosSin(270));
  });

  it('stays within a few units in the last place of the true values', () => {
    let worst = 0;
    for (let t = 0; t < 36_000; t++) {
      const [c, s] = cosSin(t / 100);
      const r = (t / 100) * (Math.PI / 180);
      worst = Math.max(
        worst,
        Math.abs(c - Math.cos(r)),
        Math.abs(s - Math.sin(r))
      );
      expect(Math.abs(c * c + s * s - 1)).toBeLessThan(5e-16);
    }
    /* Most of this is the error of `r` itself; on the reduced angle the
       two agree to one unit in the last place. */
    expect(worst).toBeLessThan(4e-15);
  });

  it('gives the same bits in Bun as here, at every hundredth', () => {
    const helper = here('../geometry/test-angle.ts');
    const script = `const m = await import(${JSON.stringify(helper)}); process.stdout.write(m.cosSinHash());`;
    const run = child.spawnSync('bun', ['-e', script], { encoding: 'utf8' });
    expect(run.error).toBeUndefined();
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toBe(cosSinHash());
  }, 60_000);
});

describe('turned boxes', () => {
  const box = { x: 10.5, y: -20, w: 120, h: 60, angle: 30 };

  it('takes a point to the page and back', () => {
    for (const angle of [0, 15, 30, 90, 137.25, 270, 359.99]) {
      const b = { ...box, angle };
      const p = { x: 3, y: 70 };
      const back = toOwn(b, toPage(b, p));
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it('turns clockwise as drawn, about the centre', () => {
    const b = { x: 0, y: 0, w: 100, h: 100, angle: 90 };
    expect(toPage(b, { x: 100, y: 50 })).toEqual({ x: 50, y: 100 });
    expect(toPage(b, { x: 50, y: 50 })).toEqual({ x: 50, y: 50 });
  });

  it('gives the corners in the order of the own corners', () => {
    const [nw, ne, se, sw] = rotatedCorners({
      x: 0,
      y: 0,
      w: 100,
      h: 40,
      angle: 180,
    });
    expect(nw).toEqual({ x: 100, y: 40 });
    expect(ne).toEqual({ x: 0, y: 40 });
    expect(se).toEqual({ x: 0, y: 0 });
    expect(sw).toEqual({ x: 100, y: 0 });
  });

  it('gives bounds round the corners, to 0.01, and an unturned box as it is', () => {
    const plain = { x: 1, y: 2, w: 3, h: 4 };
    expect(rotatedBounds(plain)).toBe(plain);
    const zero = { ...plain, angle: 0 };
    expect(rotatedBounds(zero)).toBe(zero);
    for (let a = 0; a < 360; a += 7.5) {
      const b = { ...box, angle: a };
      const r = rotatedBounds(b);
      for (const c of rotatedCorners(b)) {
        expect(c.x).toBeGreaterThanOrEqual(r.x - 0.005);
        expect(c.y).toBeGreaterThanOrEqual(r.y - 0.005);
        expect(c.x).toBeLessThanOrEqual(r.x + r.w + 0.005);
        expect(c.y).toBeLessThanOrEqual(r.y + r.h + 0.005);
      }
      for (const v of [r.x, r.y, r.x + r.w, r.y + r.h])
        expect(Math.round(v * 100) / 100).toBeCloseTo(v, 9);
    }
    expect(rotatedBounds({ x: 0, y: 0, w: 100, h: 40, angle: 90 })).toEqual({
      x: 30,
      y: -30,
      w: 40,
      h: 100,
    });
  });

  it('compares boxes with their angles', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    expect(sameBox(a, { ...a })).toBe(true);
    expect(sameBox(a, { ...a, angle: 0 })).toBe(true);
    expect(sameBox(a, { ...a, angle: 360 })).toBe(true);
    expect(sameBox(a, { ...a, angle: 30 })).toBe(false);
    expect(sameBox({ ...a, angle: 30 }, { ...a, angle: 30 })).toBe(true);
    expect(sameBox(a, { ...a, x: 1 })).toBe(false);
  });

  it('resizes in the own frame: every page corner is where the own frame puts it', () => {
    const owns = [
      { x: 0, y: 0, w: 160, h: 60 },
      { x: -40, y: -10, w: 160, h: 80 },
      { x: 20, y: 0, w: 80, h: 90 },
      { x: 0, y: 0, w: 120, h: 60 },
    ];
    for (let a = 0; a < 360; a += 15)
      for (const own of owns) {
        const b = { ...box, angle: a };
        const stored = resizedAbout(b, own);
        expect(stored.w).toBe(own.w);
        expect(stored.h).toBe(own.h);
        expect(stored.angle).toBe(a);
        const want = rotatedCorners({
          x: b.x + own.x,
          y: b.y + own.y,
          w: own.w,
          h: own.h,
        }).map(p => toPage(b, p));
        const got = rotatedCorners(stored);
        for (let i = 0; i < 4; i++) {
          expect(Math.abs(got[i].x - want[i].x)).toBeLessThanOrEqual(0.01);
          expect(Math.abs(got[i].y - want[i].y)).toBeLessThanOrEqual(0.01);
        }
      }
  });
});
