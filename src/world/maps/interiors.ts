import {
  BAKERY_SPACE_ID,
  BURGER_SHOP_SPACE_ID,
  CAFE_SPACE_ID,
  HAEDEUN_WORKSHOP_SPACE_ID,
  MY_HOME_SPACE_ID,
  NEIGHBOR_HOUSE_SPACE_ID,
} from "@/lib/api";
import type { Tile2DKey } from "../assets/worldAtlas2d";

export type RoomId =
  | "interior_my_home"
  | "interior_workshop"
  | "interior_burger_shop"
  | "interior_bakery"
  | "interior_cafe"
  | "interior_neighbor_house";

export interface RoomFurnitureSeed {
  frameKey: string;
  tx: number;
  ty: number;
  label?: string;
}

export interface RoomDefinition {
  id: RoomId;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  floor: Tile2DKey;
  spaceId: string;
  door: { tx: number; ty: number };
  decorate?: boolean;
  furniture: RoomFurnitureSeed[];
}

export const ROOMS: Record<RoomId, RoomDefinition> = {
  interior_my_home: {
    id: "interior_my_home",
    name: "마이홈 실내",
    subtitle: "내 집 · 가구 꾸미기 가능",
    width: 10,
    height: 8,
    floor: "tile_wood_floor",
    spaceId: MY_HOME_SPACE_ID,
    door: { tx: 5, ty: 7 },
    decorate: true,
    furniture: [
      { frameKey: "furn_bed", tx: 1, ty: 1, label: "아늑한 침대" },
      { frameKey: "furn_bookshelf", tx: 4, ty: 1, label: "원목 책장" },
      { frameKey: "furn_sofa", tx: 6, ty: 3, label: "패브릭 소파" },
      { frameKey: "furn_rug", tx: 4, ty: 5, label: "포근한 러그" },
    ],
  },
  interior_workshop: {
    id: "interior_workshop",
    name: "해든 목공방 실내",
    subtitle: "작업대 · 식탁 및 가구 제작",
    width: 10,
    height: 8,
    floor: "tile_wood_floor",
    spaceId: HAEDEUN_WORKSHOP_SPACE_ID,
    door: { tx: 5, ty: 7 },
    furniture: [
      { frameKey: "furn_workbench", tx: 3, ty: 2, label: "목공 작업대 (클릭하여 제작)" },
      { frameKey: "furn_bookshelf", tx: 8, ty: 1, label: "설계도 책장" },
      { frameKey: "prop_dining_table", tx: 6, ty: 4, label: "전시용 원목 식탁" },
    ],
  },
  interior_burger_shop: {
    id: "interior_burger_shop",
    name: "버거 골목 본점 실내",
    subtitle: "주방 · 생선 스튜 요리 & 함께 식사",
    width: 12,
    height: 8,
    floor: "tile_tile_floor",
    spaceId: BURGER_SHOP_SPACE_ID,
    door: { tx: 6, ty: 7 },
    furniture: [
      { frameKey: "furn_stove", tx: 2, ty: 1, label: "주방 화덕 (요리·베이킹)" },
      { frameKey: "prop_dining_table", tx: 5, ty: 4, label: "홀 식탁 (함께 식사)" },
      { frameKey: "prop_dining_table", tx: 8, ty: 4, label: "홀 식탁 (함께 식사)" },
    ],
  },
  interior_bakery: {
    id: "interior_bakery",
    name: "써니 번 베이커리 실내",
    subtitle: "오븐 · 빵 굽기 (bake.bread)",
    width: 10,
    height: 8,
    floor: "tile_tile_floor",
    spaceId: BAKERY_SPACE_ID,
    door: { tx: 5, ty: 7 },
    furniture: [
      { frameKey: "furn_stove", tx: 2, ty: 1, label: "베이커리 오븐 (빵 굽기)" },
      { frameKey: "prop_dining_table", tx: 6, ty: 4, label: "베이커리 시식 테이블" },
      { frameKey: "furn_bookshelf", tx: 8, ty: 1, label: "빵 진열대" },
    ],
  },
  interior_cafe: {
    id: "interior_cafe",
    name: "로스트 & 워크 카페 실내",
    subtitle: "휴식 · 함께 식사 & 대화",
    width: 10,
    height: 8,
    floor: "tile_wood_floor",
    spaceId: CAFE_SPACE_ID,
    door: { tx: 5, ty: 7 },
    furniture: [
      { frameKey: "furn_stove", tx: 1, ty: 1, label: "에스프레소 바" },
      { frameKey: "furn_sofa", tx: 6, ty: 2, label: "카페 소파" },
      { frameKey: "prop_dining_table", tx: 3, ty: 4, label: "카페 테이블 (함께 식사)" },
      { frameKey: "furn_rug", tx: 4, ty: 5 },
    ],
  },
  interior_neighbor_house: {
    id: "interior_neighbor_house",
    name: "이웃 주민의 집",
    subtitle: "수진의 집 · 아늑한 이웃 공간",
    width: 10,
    height: 8,
    floor: "tile_wood_floor",
    spaceId: NEIGHBOR_HOUSE_SPACE_ID,
    door: { tx: 5, ty: 7 },
    furniture: [
      { frameKey: "furn_bed", tx: 7, ty: 1, label: "이웃의 침대" },
      { frameKey: "furn_sofa", tx: 1, ty: 3, label: "거실 소파" },
      { frameKey: "furn_bookshelf", tx: 4, ty: 1, label: "책장" },
      { frameKey: "furn_rug", tx: 4, ty: 5 },
    ],
  },
};

export function isRoomId(value: string): value is RoomId {
  return value in ROOMS;
}
