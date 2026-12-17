import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ApprovedSellerGuard } from '../sellers/approved-seller.guard';
import {
  AddPhotoDto,
  UploadUrlDto,
  CreateListingDto,
  UpdateListingDto,
} from './dto/listing.dto';
import { PhotoUrlInterceptor } from '../storage/photo-url.interceptor';
import { SellerListingsService } from './seller-listings.service';

type Req_ = { user: AuthUser };

@Controller('seller/listings')
@UseGuards(JwtAuthGuard, RolesGuard, ApprovedSellerGuard)
@Roles('SELLER')
@UseInterceptors(PhotoUrlInterceptor)
export class SellerListingsController {
  constructor(private readonly listings: SellerListingsService) {}

  @Post()
  create(@Req() req: Req_, @Body() dto: CreateListingDto) {
    return this.listings.create(req.user.id, dto);
  }

  @Get()
  list(@Req() req: Req_) {
    return this.listings.list(req.user.id);
  }

  @Get(':id')
  get(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.get(req.user.id, id);
  }

  @Patch(':id')
  update(
    @Req() req: Req_,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateListingDto,
  ) {
    return this.listings.update(req.user.id, id, dto);
  }

  @Delete(':id')
  remove(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.remove(req.user.id, id);
  }

  @Post(':id/photos/upload-url')
  uploadUrl(
    @Req() req: Req_,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UploadUrlDto,
  ) {
    return this.listings.createUploadUrl(req.user.id, id, dto);
  }

  @Post(':id/photos')
  addPhoto(
    @Req() req: Req_,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddPhotoDto,
  ) {
    return this.listings.addPhoto(req.user.id, id, dto);
  }

  @Delete(':id/photos/:photoId')
  removePhoto(
    @Req() req: Req_,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    return this.listings.removePhoto(req.user.id, id, photoId);
  }

  @Post(':id/photos/:photoId/copy-to-public')
  copyProofToPublic(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string, @Param('photoId', ParseUUIDPipe) photoId: string) {
    return this.listings.copyProofToPublic(req.user.id, id, photoId);
  }

  @Post(':id/submit')
  submit(@Req() req: Req_, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.submit(req.user.id, id);
  }
}
