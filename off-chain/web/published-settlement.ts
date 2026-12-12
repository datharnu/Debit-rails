import type { Receipt } from "../src/receipt.js";

export const publishedSettlement: Omit<Receipt, "redemption"> = {
  scenario: "full",
  network: "cardano-preprod",
  acceptance: "7b3ed22b47120a28eaa92eb26a424acc10493bf1e48ba22a64a68f970858f7ce",
  funding: "70096787f0c2cc0526d7ca8012e154d6d2bfcf8ffaefe83bef91a43dbfecc253",
  repay: "f68e528084ee3f39023e89fc6836ad662a51af2cd8dc101649a2e7295b80be21",
  close: "51850d03128ba062037df8536939e2aa010a0732d8e78f6d690edca655ec262e",
  marker: "85e2dea1c86a3a5c715749aca1701f3fe1b02f34899a7e2aaf59e1500367a11c",
  invoicePolicy: "ac182f9e3680fa73423f43274d2e6b0b6382d4e0ea537357af13398c",
  poolPolicy: "a95302c2c49b9e21dac690b41de31be52dfbeebca05b724fff81a515",
  poolAddress: "addr_test1wz54xqkzcjdeugw6c6gtg80rr0jjm7lwhjs9kuj0l7q629gps5fu5",
  currency: "078a34e969ac64d174df98fc1980487d121cabd391a02890e37c68d2544553545f555344",
  supplier: "addr_test1qpeykxphw2htpt2lhrw8rrxpuduv28cqc8z67tdeuhcgngzujnk8m6d7gpns0u4e0nugr7k8s6rsjsz24308lvnx7f0sqat52v",
  treasury: "addr_test1qzwgx2cd3mqhc7g850ymzaeu80apjy3ecvl4025az53ndjvjld9g2kv3cx9dxxjljh7ktvdr0ret0ejum0h4l8vrtaqqjlshzj",
};
