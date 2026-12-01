import type { Room } from '@/lib/rooms'

type DefaultInventoryRow = {
  item_id: string
  room: Room
  quantity: number
  condition: string
}

export type DefaultNamedInventoryRow = {
  item_name: string
  item_category: string
  item_default_room: Room
  room: Room
  quantity: number
  condition: string
}

type DefaultSurfaceRow = {
  surface: string
  material: string | null
  condition: string
  room: Room | null
}

export const DEFAULT_INVENTORY: DefaultInventoryRow[] = [
  { item_id: '96bbd544-34c8-4579-ad0e-ec09f5754d29', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '716bdb00-4804-4b8e-8ce4-74b0c3db3f50', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '9ef3e857-844a-44d8-8086-68e7cc447e32', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '9b64ef22-3167-49c9-8fa4-a2e4aad805fe', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: 'c2f88e8b-a8a5-4e83-9734-c4a40987f13d', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '2b9fcd4f-6306-4596-a7b3-5cc2b71a5987', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '352f17c3-c42e-4ce4-b10a-aef5a56f660a', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '59673789-fd47-43ff-8d39-a4b025dba1cb', room: 'Chambre', quantity: 1, condition: 'Neuf' },
  { item_id: '9ac3f64f-274d-48bc-a146-ec0439e75313', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: 'd38ac4b7-0e0d-47e1-89b8-e8a5272367ec', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '9470aedb-ce2b-4a48-b88d-3059a8c190fa', room: 'Chambre', quantity: 2, condition: 'Bon état' },
  { item_id: 'e90a885c-fc28-4032-ac4c-54b0b0400dc3', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '837f53aa-07e1-4a21-acc5-f5ba3544c095', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: 'df08f47b-dfd9-4983-aaa6-61895bfea5e6', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '05cd387a-f6c4-4612-a289-f1d143768d4b', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '43eaeba2-26f5-41db-a797-5f393f4ff099', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '89361506-4c28-4299-8866-d938990b6aba', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: 'db5ba569-d0c6-4ef7-8696-149c5bdb05c4', room: 'Chambre', quantity: 1, condition: 'Bon état' },
  { item_id: '0d894a58-035f-42ff-b295-e62f080f6358', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: '4a1071fd-8916-40fe-aa63-3c7e5bd2eac5', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: '5c8411f4-3878-4c2d-bf30-5fbeafadfb67', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: '5c2b9683-d2c0-4e0a-9a76-3bcb53f1c2b0', room: 'Cuisine', quantity: 2, condition: 'Bon état' },
  { item_id: '1f423447-0e43-4e5a-9b95-1a44dbcebfd5', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '990f8336-9bd6-43ea-8cd8-4b5ce168c169', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: 'ba173f54-6f11-4fa5-9ac1-5e8a05781fb5', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '6aecc584-a452-4245-b048-fefd38b36c91', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '35b9683a-386c-4b1f-bcb6-4524f399a9d1', room: 'Cuisine', quantity: 2, condition: 'Bon état' },
  { item_id: 'a0797dc6-5919-4b3d-a610-6ca80c173115', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: '3be488b2-6fcd-46fb-b4db-a61d9d68c838', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: 'e4726fe9-d493-4086-a983-2276e2786c56', room: 'Cuisine', quantity: 2, condition: 'Bon état' },
  { item_id: 'a6316d40-4aa0-4c31-9e9e-078354c316d5', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: 'b42b0bb2-885d-4381-af14-6e5c5537bf61', room: 'Cuisine', quantity: 3, condition: 'Bon état' },
  { item_id: 'a8a34a92-1de7-4b7b-b977-b1fd12ccc3d2', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '57cf03af-efb7-4e5d-9750-3cb112bbaddc', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '3f140638-d50d-42ad-b69a-207db4642b16', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: 'b3850930-fc16-47dd-b768-6d4bdfa4fa3c', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: '58c1365d-7f8a-4d3c-aa07-94dae70e8afd', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: 'ac0392bc-165f-424d-a679-23d6d61ef67f', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '5a3e730a-d6a5-44cc-b2b6-259c55d14f12', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '2b8f4ee0-199c-4642-ac40-98c416802dfe', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '91b97798-2e45-4490-8865-5a754657e693', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: 'd3db398c-f176-4f09-b938-f1109582cade', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: 'd38ac4b7-0e0d-47e1-89b8-e8a5272367ec', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '3ef32607-e474-484f-b09b-b4abc5b5f9fc', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '84214b39-96d4-4d12-b379-6b39f0805480', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '7fa275f5-16dd-40fb-b17e-daf5903a4afd', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: 'd5206a41-d6f6-467e-a69d-d1f09fbd1aeb', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '8de8f52f-4f3d-45ec-92bf-13e49c8fdb11', room: 'Cuisine', quantity: 1, condition: "État d'usage" },
  { item_id: 'ed91b643-33b9-4fcc-b2b7-c6c7218aa62a', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '30d6d29e-16a6-4c2d-8c00-0118881a0a10', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: 'cb6b7750-c6d6-47e5-9fe9-946d53912254', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_id: '3e1ae581-07cd-46c4-ab02-ce4ed3446ef4', room: 'Cuisine', quantity: 2, condition: 'Bon état' },
  { item_id: 'bb015beb-b758-40b3-955a-6324e3ec68b0', room: 'Cuisine', quantity: 2, condition: 'Bon état' },
  { item_id: 'a3f52343-fc7f-464c-9e2a-0f1acafe1065', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: '1a8e77d4-3781-4c80-bc8e-547e0aae5f0a', room: 'Cuisine', quantity: 4, condition: 'Bon état' },
  { item_id: '7e81c789-3d24-4fe6-aabe-1838db8721ca', room: 'Parties communes', quantity: 1, condition: "État d'usage" },
  { item_id: 'fe9becfb-8f58-4fb6-a589-9efcbd1a9969', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '3c2fdc57-5b5d-4f5c-9f4d-3128d88d3f4a', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '9bcb7fd5-72ab-4188-aa9a-0b06d3f0546c', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '4fea976c-b26e-4478-ae7e-055b78adb4f6', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '3e44e8d0-ef1a-4719-862e-8cbd3903bb05', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '55544d72-5243-46ac-9433-314835f9e7c3', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '113ec7fe-2081-4bd4-a13a-cefa69ce4580', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '538172d6-875f-46c5-b040-a62f0f795438', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '03b281e8-18eb-4e98-a24b-5dc0cb7a744a', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '93e96267-c339-4187-ba90-88a01e33a9fb', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '291b7897-adc5-4308-a1a7-9268eeb73d8d', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: 'dba5ac1a-7cc1-4e85-a5c3-dcca5c14341d', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '4a16f642-f7ca-4bf9-ac9d-0b47350338f0', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '628d264e-51c0-47f1-a7ec-1a92b8180e44', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: 'fdab61cc-ff71-43f0-a819-a7222aa4c67e', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: 'fdab61cc-ff71-43f0-a819-a7222aa4c67e', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '2d61e4f8-043c-4239-a34a-d79532aa1242', room: 'Salle de bains', quantity: 2, condition: 'Bon état' },
  { item_id: '54d91a1d-c244-4e06-bb7c-887f6a2edfd1', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: '06135bc7-15fb-4b97-b7cc-759906ad5587', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: 'c3353f2b-2c3b-492e-ae5f-7db1794de912', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
  { item_id: 'd7e32fac-13ef-4895-bcab-50578daf1c50', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: '9ef3e857-844a-44d8-8086-68e7cc447e32', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: '1aaf125a-502a-4737-9b04-3bc7d0755ca3', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: 'ed8c5043-d04c-4eee-a88a-1b211cd7dbe6', room: 'Salon', quantity: 2, condition: 'Bon état' },
  { item_id: '055539f0-fe6f-4e15-a8c3-52df0ec1d854', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: '055539f0-fe6f-4e15-a8c3-52df0ec1d854', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: '93729f38-2a64-4fdc-8d3d-92313a9ec5aa', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: 'f3238834-f236-470f-8ad5-90eb837fa2c5', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: '93a13609-f39d-4bff-8822-c23c378d81c4', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: 'df08f47b-dfd9-4983-aaa6-61895bfea5e6', room: 'Salon', quantity: 2, condition: 'Bon état' },
  { item_id: '05cd387a-f6c4-4612-a289-f1d143768d4b', room: 'Salon', quantity: 2, condition: 'Bon état' },
  { item_id: '8f417e5d-bac8-44aa-b65f-ce8b907d8265', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: '79000299-1a01-4191-97c2-7980640da931', room: 'Salon', quantity: 1, condition: 'Bon état' },
  { item_id: 'db5ba569-d0c6-4ef7-8696-149c5bdb05c4', room: 'Salon', quantity: 1, condition: 'Bon état' },
]

export const DEFAULT_EDL: DefaultSurfaceRow[] = [
  { surface: 'Évier', material: null, condition: 'Bon état', room: 'Cuisine' },
  { surface: 'Fenêtre (vitre, cadre, poignée)', material: 'Verre', condition: 'Bon état', room: 'Salon' },
  { surface: 'Lavabo (y compris robinetterie et joints)', material: null, condition: 'Bon état', room: 'Salle de bains' },
  { surface: 'Mur', material: 'Peinture', condition: 'Bon état', room: 'Salle de bains' },
  { surface: 'Mur', material: 'Lambris', condition: 'Bon état', room: 'Salon' },
  { surface: 'Mur', material: 'Lambris', condition: 'Bon état', room: 'Chambre' },
  { surface: 'Plafond', material: 'Peinture', condition: "État d'usage", room: 'Salle de bains' },
  { surface: 'Plafond', material: 'Peinture', condition: "État d'usage", room: 'Chambre' },
  { surface: 'Plafond', material: 'Peinture', condition: "État d'usage", room: 'Salon' },
  { surface: 'Spot 2 lumières', material: null, condition: 'Bon état', room: 'Salon' },
  { surface: 'Spot 2 lumières', material: null, condition: 'Bon état', room: 'Cuisine' },
  { surface: 'Spot 2 lumières', material: null, condition: 'Bon état', room: 'Salle de bains' },
  { surface: 'Spot 1 lumière', material: null, condition: 'Bon état', room: 'Chambre' },
  { surface: 'Porte (y compris cadre, poignée)', material: 'Bois', condition: 'Bon état', room: 'Salon' },
  { surface: 'Porte (y compris cadre, poignée)', material: 'Peinture', condition: 'Bon état', room: 'Salle de bains' },
  { surface: 'Sol', material: 'Vinyl', condition: 'Bon état', room: 'Cuisine' },
  { surface: 'Sol', material: 'Vinyl', condition: 'Bon état', room: 'Salle de bains' },
  { surface: 'Sol', material: 'Parquet', condition: 'Bon état', room: 'Salon' },
  { surface: 'Sol', material: 'Parquet', condition: 'Bon état', room: 'Chambre' },
  { surface: 'Tableau électrique', material: 'Plastique', condition: 'Bon état', room: 'Salon' },
  { surface: 'Trappe de visite', material: 'Plastique', condition: 'Bon état', room: 'Chambre' },
  { surface: 'Ventilation', material: 'Plastique', condition: 'Bon état', room: 'Salle de bains' },
  { surface: 'Ventilation', material: 'Plastique', condition: 'Bon état', room: 'Cuisine' },
  { surface: "WC (y compris chasse d'eau, joints et abattant)", material: null, condition: 'Bon état', room: 'Toilettes' },
]

export const DEFAULT_INVENTORY_NAMED: DefaultNamedInventoryRow[] = [
  { item_name: 'Saladier', item_category: 'Meuble ou objet', item_default_room: 'Cuisine', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_name: 'Passoire', item_category: 'Meuble ou objet', item_default_room: 'Cuisine', room: 'Cuisine', quantity: 1, condition: 'Bon état' },
  { item_name: 'Porte-serviette', item_category: 'Meuble ou objet', item_default_room: 'Salle de bains', room: 'Salle de bains', quantity: 1, condition: 'Bon état' },
]
